/**
 * Unified Multi-AI Provider Dispatcher & Image Generation Service
 */

'use strict';

const { getProviderConfigs } = require('../../config/providers');
const { cleanRoboticPhrasing } = require('../humanizer');
const { callOpenAICompatible } = require('./openaiCompatible');
const { callClaude } = require('./anthropicAdapter');
const { callGemini } = require('./geminiAdapter');
const { generatePreviewResponse } = require('./previewFallback');

async function invokeProvider({
  providerId,
  routing,
  systemPrompt,
  messages,
  attachment = null,
  documentText = '',
  knowledgeContext = [],
  webSearch = null,
  assistant = null,
  humanizePolish = true,
  temperature = 0.65
}) {
  const configs = getProviderConfigs();
  const provider = configs[providerId];

  if (!provider) {
    throw new Error(`Unknown AI provider: ${providerId}`);
  }

  const lastUserPrompt = messages[messages.length - 1]?.content || '';

  if (!provider.configured) {
    return generatePreviewResponse({
      providerInfo: provider,
      routing,
      prompt: lastUserPrompt,
      knowledgeContext,
      webSearch,
      documentText,
      assistant
    });
  }

  let result;
  switch (provider.id) {
    case 'openai':
      result = await callOpenAICompatible({
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: process.env.OPENAI_API_KEY.trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment,
        temperature
      });
      break;

    case 'deepseek':
      result = await callOpenAICompatible({
        endpoint: `${provider.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        apiKey: process.env.DEEPSEEK_API_KEY.trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment: null,
        temperature
      });
      break;

    case 'perplexity':
      result = await callOpenAICompatible({
        endpoint: 'https://api.perplexity.ai/chat/completions',
        apiKey: process.env.PERPLEXITY_API_KEY.trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment: null,
        temperature
      });
      break;

    case 'opensource':
      result = await callOpenAICompatible({
        endpoint: `${provider.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        apiKey: (process.env.OPENSOURCE_API_KEY || '').trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment: null,
        temperature,
        extraHeaders: {
          'HTTP-Referer': 'https://afrivertex.com',
          'X-Title': 'AfriVertex AI Studio'
        }
      });
      break;

    case 'anthropic':
      result = await callClaude({
        apiKey: process.env.ANTHROPIC_API_KEY.trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment,
        temperature
      });
      break;

    case 'gemini':
      result = await callGemini({
        apiKey: process.env.GEMINI_API_KEY.trim(),
        model: provider.defaultModel,
        systemPrompt,
        messages,
        attachment,
        temperature
      });
      break;

    default:
      throw new Error(`Unsupported provider handler: ${provider.id}`);
  }

  const finalText = humanizePolish ? cleanRoboticPhrasing(result.text) : result.text;

  return {
    text: finalText,
    citations: result.citations || [],
    modelUsed: result.modelUsed || provider.defaultModel,
    usage: result.usage || null,
    simulated: false
  };
}

function buildPreviewSvgDataUrl(promptText) {
  const safe = String(promptText || 'AfriVertex Concept Visual')
    .replace(/[<>&"']/g, '')
    .slice(0, 68);
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">',
    '<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">',
    '<stop offset="0%" stop-color="#051107"/><stop offset="55%" stop-color="#113812"/><stop offset="100%" stop-color="#6d4a06"/>',
    '</linearGradient></defs>',
    '<rect width="800" height="450" fill="url(#g)"/>',
    '<circle cx="640" cy="120" r="95" fill="#22c55e" fill-opacity="0.16" stroke="#22c55e" stroke-opacity="0.45"/>',
    '<circle cx="170" cy="330" r="120" fill="#e5a93c" fill-opacity="0.12" stroke="#e5a93c" stroke-opacity="0.4"/>',
    '<text x="48" y="90" fill="#4ade80" font-family="Arial,sans-serif" font-size="16" font-weight="bold" letter-spacing="3">AFRIVERTEX IMAGE STUDIO · PREVIEW CONCEPT</text>',
    `<text x="48" y="140" fill="#ffffff" font-family="Arial,sans-serif" font-size="22" font-weight="bold">${safe}</text>`,
    '<text x="48" y="400" fill="#cbd5e1" font-family="Arial,sans-serif" font-size="14">Set OPENAI_API_KEY in ai-server/.env to generate live AI visuals with gpt-image-1 / DALL-E.</text>',
    '</svg>'
  ].join('');
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

async function generateImage({ prompt, size = '1024x1024' }) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Image prompt is required.');
  }

  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!openaiKey) {
    return {
      simulated: true,
      modelUsed: 'preview-concept-svg',
      imageUrl: buildPreviewSvgDataUrl(cleanPrompt),
      note: 'Starter Preview Mockup returned because OPENAI_API_KEY is not configured in ai-server/.env.'
    };
  }

  const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
  const payload = {
    model,
    prompt: cleanPrompt,
    size
  };
  if (model.startsWith('dall-e')) {
    payload.response_format = 'b64_json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI Image API HTTP ${res.status}`);
    }

    const item = data?.data?.[0];
    const imageUrl = item?.b64_json
      ? `data:image/png;base64,${item.b64_json}`
      : item?.url;

    if (!imageUrl) {
      throw new Error('Image generation returned empty image data.');
    }

    return {
      simulated: false,
      modelUsed: model,
      imageUrl,
      revisedPrompt: item?.revised_prompt || cleanPrompt
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  invokeProvider,
  generateImage
};
