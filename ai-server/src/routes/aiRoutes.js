/**
 * AfriVertex Multi-AI & Orchestration Routes
 * /api/health, /api/providers, /api/chat, /api/council, /api/humanize, /api/image/generate
 */

'use strict';

const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const { getPublicProvidersSummary } = require('../config/providers');
const { checkUserDailyQuota } = require('../services/auth');
const { buildHumanizedSystemPrompt, cleanRoboticPhrasing } = require('../services/humanizer');
const { getAssistantById, searchKnowledge } = require('../services/knowledgeCenter');
const { searchInternet } = require('../services/webSearch');
const { selectModel } = require('../services/router');
const { invokeProvider, generateImage } = require('../services/providers');
const { runMultiAICouncil } = require('../services/council');
const { readCollection, writeCollection, appendUsageLog, isEncryptedAtRest } = require('../services/storage');

function getWorkspaceId(req) {
  return req.user ? (req.user.organization || req.user.id) : 'public';
}

function buildCombinedMessages({ messages, prompt, documentText, documentName }) {
  const history = Array.isArray(messages) ? messages.slice(-14) : [];
  let userContent = String(prompt || '').trim();

  if (documentText && documentText.trim()) {
    const label = documentName ? `Attached Document (${documentName})` : 'Attached Document';
    const trimmedDoc = documentText.trim().slice(0, 24000);
    userContent = `${userContent}\n\n[${label}]\n${trimmedDoc}`;
  }

  return [...history, { role: 'user', content: userContent }];
}

async function prepareAiExecutionContext(req) {
  const {
    prompt = '',
    messages = [],
    provider = 'auto',
    capability = 'auto',
    tone = 'conversational',
    language = 'English',
    humanizePolish = true,
    privacyMode = false,
    assistantId = 'afrivertex-concierge',
    documentText = '',
    documentName = '',
    attachment = null,
    useKnowledgeCenter = true,
    useWebSearch = true
  } = req.body || {};

  if (!String(prompt || '').trim() && !String(documentText || '').trim() && !attachment) {
    const err = new Error('Please enter a prompt or attach a document or image.');
    err.statusCode = 400;
    throw err;
  }

  const quota = checkUserDailyQuota(req.user);
  if (!quota.allowed) {
    const err = new Error(`Daily usage limit reached (${quota.usedToday}/${quota.limit}). Upgrade plan or try again tomorrow.`);
    err.statusCode = 429;
    throw err;
  }

  const workspaceId = getWorkspaceId(req);
  const assistant = getAssistantById(assistantId, { workspaceId });
  const userPrefs = req.user?.preferences || {};
  const effectiveTone = tone || userPrefs.tone || assistant?.defaultTone || 'conversational';
  const effectiveLanguage = language || userPrefs.language || 'English';

  const knowledgeContext = useKnowledgeCenter
    ? searchKnowledge(prompt || documentText.slice(0, 400), {
        workspaceId,
        collectionFilter: assistant?.collectionFilter || 'all',
        limit: 4
      })
    : [];

  const shouldSearchWeb = Boolean(useWebSearch) && !privacyMode && Boolean(String(prompt || '').trim());
  const effectiveCap = capability === 'auto'
    ? selectModel({ prompt, requestedProvider: provider, capabilityHint: capability, documentText, privacyMode, assistant }).capability
    : capability;

  const webSearch = shouldSearchWeb
    ? await searchInternet(prompt, { capability: effectiveCap, maxResults: 8 })
    : { query: '', directAnswer: null, results: [], citations: [] };

  const systemPrompt = buildHumanizedSystemPrompt({
    tone: effectiveTone,
    language: effectiveLanguage,
    capability: effectiveCap,
    assistant,
    knowledgeContext,
    webResults: webSearch.results,
    userPreferences: userPrefs
  });

  const combinedMessages = buildCombinedMessages({ messages, prompt, documentText, documentName });

  return {
    prompt: String(prompt || '').trim(),
    provider,
    capability,
    effectiveTone,
    effectiveLanguage,
    humanizePolish: Boolean(humanizePolish),
    privacyMode: Boolean(privacyMode),
    assistant,
    workspaceId,
    knowledgeContext,
    webSearch,
    systemPrompt,
    combinedMessages,
    documentText,
    attachment,
    quota
  };
}

function persistConversationTurn({ user, conversationId, titleSeed, userPrompt, assistantPayload }) {
  if (!user) return null;

  const conversations = readCollection('conversations');
  let convo = conversationId
    ? conversations.find((c) => c.id === conversationId && c.userId === user.id)
    : null;

  const now = new Date().toISOString();
  if (!convo) {
    convo = {
      id: conversationId || crypto.randomUUID(),
      userId: user.id,
      title: String(titleSeed || 'AfriVertex AI Session').slice(0, 80),
      createdAt: now,
      updatedAt: now,
      messages: []
    };
    conversations.unshift(convo);
  }

  convo.messages.push(
    { id: crypto.randomUUID(), role: 'user', content: userPrompt, timestamp: now },
    { id: crypto.randomUUID(), role: 'assistant', ...assistantPayload, timestamp: now }
  );
  convo.updatedAt = now;

  if (conversations.length > 1000) conversations.length = 1000;
  writeCollection('conversations', conversations);
  return convo.id;
}

router.get('/health', (_req, res) => {
  const providers = getPublicProvidersSummary();
  const liveCount = providers.filter((p) => p.configured).length;
  res.json({
    ok: true,
    service: 'AfriVertex Multi-AI Orchestration Server',
    timestamp: new Date().toISOString(),
    encryptionAtRest: isEncryptedAtRest(),
    configuredProviders: liveCount,
    totalProviders: providers.length,
    mode: liveCount > 0 ? 'live' : 'starter_preview'
  });
});

router.get('/providers', (_req, res) => {
  res.json({
    providers: getPublicProvidersSummary()
  });
});

router.post('/chat', async (req, res, next) => {
  const started = Date.now();
  try {
    const ctx = await prepareAiExecutionContext(req);
    const hasImage = Boolean(ctx.attachment && ctx.attachment.dataUrl && ctx.attachment.type === 'image');

    const routing = selectModel({
      prompt: ctx.prompt,
      requestedProvider: ctx.provider,
      capabilityHint: ctx.capability,
      hasImage,
      documentText: ctx.documentText,
      privacyMode: ctx.privacyMode,
      assistant: ctx.assistant
    });

    // Rebuild system prompt aligned to detected capability & live web grounding
    const systemPrompt = buildHumanizedSystemPrompt({
      tone: ctx.effectiveTone,
      language: ctx.effectiveLanguage,
      capability: routing.capability,
      assistant: ctx.assistant,
      knowledgeContext: ctx.knowledgeContext,
      webResults: ctx.webSearch?.results || [],
      userPreferences: req.user?.preferences || {}
    });

    const result = await invokeProvider({
      providerId: routing.selectedProvider,
      routing,
      systemPrompt,
      messages: ctx.combinedMessages,
      attachment: ctx.attachment,
      documentText: ctx.documentText,
      knowledgeContext: ctx.knowledgeContext,
      webSearch: ctx.webSearch,
      assistant: ctx.assistant,
      humanizePolish: ctx.humanizePolish
    });

    const mergedCitations = [
      ...(result.citations || []),
      ...(ctx.webSearch?.citations || [])
    ];

    const latencyMs = Date.now() - started;

    appendUsageLog({
      userId: req.user ? req.user.id : 'guest',
      workspaceId: ctx.workspaceId,
      provider: routing.selectedProvider,
      model: result.modelUsed,
      mode: 'chat',
      capability: routing.capability,
      promptChars: ctx.prompt.length + String(ctx.documentText || '').length,
      responseChars: result.text.length,
      latencyMs,
      simulated: result.simulated
    });

    const savedConversationId = persistConversationTurn({
      user: req.user,
      conversationId: req.body?.conversationId,
      titleSeed: ctx.prompt || ctx.assistant?.name,
      userPrompt: ctx.prompt,
      assistantPayload: {
        content: result.text,
        provider: routing.selectedProvider,
        providerName: routing.providerInfo.name,
        model: result.modelUsed,
        capability: routing.capability,
        citations: mergedCitations,
        simulated: Boolean(result.simulated)
      }
    });

    res.json({
      mode: 'chat',
      conversationId: savedConversationId,
      provider: routing.selectedProvider,
      providerName: routing.providerInfo.name,
      providerRole: routing.providerInfo.role,
      model: result.modelUsed,
      capability: routing.capability,
      selectionMode: routing.selectionMode,
      routingReason: routing.reason,
      fallbackApplied: routing.fallbackApplied,
      simulated: Boolean(result.simulated),
      answer: result.text,
      citations: mergedCitations,
      webSources: ctx.webSearch?.citations || [],
      knowledgeSources: ctx.knowledgeContext.map((k) => ({ title: k.title, collection: k.collection, score: k.score })),
      assistantUsed: ctx.assistant?.name,
      latencyMs
    });
  } catch (err) {
    next(err);
  }
});

router.post('/council', async (req, res, next) => {
  const started = Date.now();
  try {
    const ctx = await prepareAiExecutionContext(req);
    const members = Array.isArray(req.body?.members) ? req.body.members : ['openai', 'anthropic', 'deepseek'];

    const councilResult = await runMultiAICouncil({
      prompt: ctx.prompt,
      messages: ctx.combinedMessages,
      systemPrompt: ctx.systemPrompt,
      attachment: ctx.attachment,
      documentText: ctx.documentText,
      knowledgeContext: ctx.knowledgeContext,
      webSearch: ctx.webSearch,
      assistant: ctx.assistant,
      members,
      humanizePolish: ctx.humanizePolish,
      tone: ctx.effectiveTone,
      language: ctx.effectiveLanguage
    });

    const latencyMs = Date.now() - started;

    appendUsageLog({
      userId: req.user ? req.user.id : 'guest',
      workspaceId: ctx.workspaceId,
      provider: 'council',
      model: councilResult.synthesis.judge,
      mode: 'council',
      capability: ctx.capability,
      promptChars: ctx.prompt.length,
      responseChars: councilResult.synthesis.finalAnswer.length,
      latencyMs,
      simulated: councilResult.synthesis.simulated
    });

    const savedConversationId = persistConversationTurn({
      user: req.user,
      conversationId: req.body?.conversationId,
      titleSeed: `[Council] ${ctx.prompt}`,
      userPrompt: ctx.prompt,
      assistantPayload: {
        content: councilResult.synthesis.finalAnswer,
        provider: 'council',
        providerName: 'Multi-AI Council',
        model: councilResult.synthesis.judge,
        simulated: Boolean(councilResult.synthesis.simulated),
        council: councilResult
      }
    });

    res.json({
      mode: 'council',
      conversationId: savedConversationId,
      simulated: Boolean(councilResult.synthesis.simulated),
      panelResponses: councilResult.panelResponses,
      synthesis: councilResult.synthesis,
      webSources: ctx.webSearch?.citations || [],
      knowledgeSources: ctx.knowledgeContext.map((k) => ({ title: k.title, collection: k.collection, score: k.score })),
      latencyMs
    });
  } catch (err) {
    next(err);
  }
});

router.post('/humanize', async (req, res, next) => {
  try {
    const { text = '', tone = 'conversational', language = 'English' } = req.body || {};
    if (!String(text).trim()) {
      return res.status(400).json({ error: 'Draft text is required for human-centered rewriting.' });
    }

    const routing = selectModel({
      prompt: 'rewrite editorial clarity human natural prose',
      requestedProvider: 'auto',
      capabilityHint: 'documents'
    });

    const systemPrompt = buildHumanizedSystemPrompt({
      tone,
      language,
      capability: 'documents'
    });

    const prompt = [
      'Rewrite the following draft so it reads naturally, clearly, and humanly.',
      'Preserve every factual claim, number, and core point accurately while eliminating repetitive phrasing and robotic filler.',
      '',
      text.trim()
    ].join('\n');

    const result = await invokeProvider({
      providerId: routing.selectedProvider,
      routing,
      systemPrompt,
      messages: [{ role: 'user', content: prompt }],
      humanizePolish: true
    });

    const rewritten = result.simulated
      ? cleanRoboticPhrasing(String(text))
      : result.text;

    res.json({
      rewritten,
      providerUsed: routing.providerInfo.name,
      simulated: Boolean(result.simulated),
      note: result.simulated
        ? 'Applied deterministic structural humanization pass (connect an API key in ai-server/.env for deep full-prose rewriting).'
        : 'Completed multi-engine human-centered editorial rewrite.'
    });
  } catch (err) {
    next(err);
  }
});

router.post('/image/generate', async (req, res, next) => {
  try {
    const { prompt = '', size = '1024x1024' } = req.body || {};
    const result = await generateImage({ prompt, size });

    appendUsageLog({
      userId: req.user ? req.user.id : 'guest',
      workspaceId: getWorkspaceId(req),
      provider: 'openai-image',
      model: result.modelUsed,
      mode: 'image_generation',
      capability: 'image',
      promptChars: String(prompt).length,
      responseChars: 0,
      latencyMs: 0,
      simulated: result.simulated
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
