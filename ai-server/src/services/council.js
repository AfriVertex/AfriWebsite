/**
 * AfriVertex Multi-AI Council Orchestrator
 * Dispatches the same question concurrently to ChatGPT, Claude, and DeepSeek
 * (plus optional Gemini / Perplexity if included), compares all engine answers,
 * and runs a dedicated Synthesis pass to surface:
 *   - Consensus / Agreements
 *   - Disagreements & Trade-offs
 *   - Uncertainties & Verification Notes
 *   - Final Humanized Unified Answer
 */

'use strict';

const { getProviderConfigs } = require('../config/providers');
const { cleanRoboticPhrasing } = require('./humanizer');
const { invokeProvider } = require('./providers');

const CORE_COUNCIL_MEMBERS = ['openai', 'anthropic', 'deepseek'];

async function runMultiAICouncil({
  prompt,
  messages,
  systemPrompt,
  attachment = null,
  documentText = '',
  knowledgeContext = [],
  assistant = null,
  members = CORE_COUNCIL_MEMBERS,
  humanizePolish = true,
  tone = 'conversational',
  language = 'English'
}) {
  const configs = getProviderConfigs();
  const requestedMembers = (Array.isArray(members) && members.length >= 2 ? members : CORE_COUNCIL_MEMBERS)
    .filter((id) => Boolean(configs[id]));

  // Query all Council engines concurrently
  const panelTasks = requestedMembers.map(async (providerId) => {
    const started = Date.now();
    try {
      const result = await invokeProvider({
        providerId,
        routing: {
          selectedProvider: providerId,
          reason: `Multi-AI Council panel member (${configs[providerId].name})`
        },
        systemPrompt,
        messages,
        attachment,
        documentText,
        knowledgeContext,
        assistant,
        humanizePolish
      });

      return {
        provider: providerId,
        name: configs[providerId].name,
        role: configs[providerId].role,
        model: result.modelUsed,
        simulated: Boolean(result.simulated),
        latencyMs: Date.now() - started,
        answer: result.text,
        citations: result.citations || [],
        status: 'ok'
      };
    } catch (err) {
      return {
        provider: providerId,
        name: configs[providerId].name,
        role: configs[providerId].role,
        model: configs[providerId].defaultModel,
        simulated: false,
        latencyMs: Date.now() - started,
        answer: '',
        error: err.message,
        status: 'error'
      };
    }
  });

  const panelResponses = await Promise.all(panelTasks);
  const liveResponses = panelResponses.filter((r) => r.status === 'ok' && !r.simulated && r.answer);

  // Pick a live configured synthesis judge (prefer Claude -> ChatGPT -> Gemini -> any live responder)
  const judgeOrder = ['anthropic', 'openai', 'gemini', 'deepseek', 'opensource'];
  const judgeId = judgeOrder.find((id) => configs[id]?.configured);

  let synthesis;

  if (judgeId && liveResponses.length > 0) {
    const synthesisPrompt = [
      'You are the Chief Editorial Synthesizer of the AfriVertex Multi-AI Council.',
      `Compare the following independent answers produced for this user question: "${prompt}"`,
      '',
      ...liveResponses.map((r) => `--- ${r.name} (${r.role}) ---\n${r.answer}\n`),
      'Return valid JSON ONLY (no markdown code fences around the JSON) with these exact keys:',
      '{',
      '  "agreements": ["concise bullet of core agreement..."],',
      '  "disagreements": ["concise bullet noting where models differ or emphasize different risks..."],',
      '  "uncertainties": ["concise bullet noting assumptions, missing context, or items that need live verification..."],',
      `  "finalAnswer": "A deeply cohesive, natural, human-centered synthesis in ${language} (${tone} tone) combining the strongest points cleanly with zero robotic boilerplate."`,
      '}'
    ].join('\n');

    try {
      const synthResult = await invokeProvider({
        providerId: judgeId,
        routing: { selectedProvider: judgeId, reason: 'Multi-AI Council Synthesizer' },
        systemPrompt:
          'You synthesize multiple AI viewpoints into clear, honest, conversational human-centered advice. Always emit valid JSON matching the requested schema.',
        messages: [{ role: 'user', content: synthesisPrompt }],
        humanizePolish: false,
        temperature: 0.45
      });

      const jsonText = synthResult.text
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = JSON.parse(jsonText);
      synthesis = {
        judge: configs[judgeId].name,
        simulated: false,
        agreements: Array.isArray(parsed.agreements) ? parsed.agreements : [],
        disagreements: Array.isArray(parsed.disagreements) ? parsed.disagreements : [],
        uncertainties: Array.isArray(parsed.uncertainties) ? parsed.uncertainties : [],
        finalAnswer: humanizePolish
          ? cleanRoboticPhrasing(String(parsed.finalAnswer || ''))
          : String(parsed.finalAnswer || '')
      };
    } catch {
      // Fallback gracefully if judge emitted prose instead of strict JSON
      synthesis = {
        judge: configs[judgeId].name,
        simulated: false,
        agreements: liveResponses.map((r) => `${r.name} provided a verified live response.`),
        disagreements: ['Structured JSON comparison could not be parsed; unified response follows directly below.'],
        uncertainties: [],
        finalAnswer: cleanRoboticPhrasing(liveResponses[0].answer)
      };
    }
  } else {
    // Starter Preview Council comparison when keys are not yet configured
    const allOk = panelResponses.filter((r) => r.status === 'ok');
    synthesis = buildPreviewSynthesis(allOk, knowledgeContext, prompt);
  }

  return {
    panelResponses,
    synthesis
  };
}

function buildPreviewSynthesis(panelResponses, knowledgeContext, prompt) {
  const configuredCount = panelResponses.filter((r) => !r.simulated).length;

  const agreements = knowledgeContext.length > 0
    ? [
        `All Council engines aligned on AfriVertex Knowledge Center records (${knowledgeContext.map((k) => k.title).join(', ')}).`,
        'Consistent emphasis on factual clarity and human-centered conversational tone.'
      ]
    : [
        `All ${panelResponses.length} Council perspectives (${panelResponses.map((p) => p.name).join(', ')}) processed your prompt structure under AfriVertex editorial tone rules.`
      ];

  const disagreements = [
    'In live operation with API keys enabled, ChatGPT focuses on broad clarity, Claude prioritizes deep structured nuance, and DeepSeek specializes in technical implementation details.'
  ];

  const uncertainties = configuredCount === 0
    ? [
        'Running in Starter Preview Mode: add OPENAI_API_KEY, ANTHROPIC_API_KEY, and DEEPSEEK_API_KEY in ai-server/.env to unlock live independent model deliberation.'
      ]
    : [
        `Only ${configuredCount} of ${panelResponses.length} requested engines currently have live API keys.`
      ];

  const primaryContextText = knowledgeContext.length > 0
    ? knowledgeContext.slice(0, 2).map((k) => k.excerpt).join('\n\n')
    : `Your prompt ("${String(prompt || '').slice(0, 120)}") has passed through the Multi-AI Council pipeline. Add your provider API keys in \`ai-server/.env\` so ChatGPT, Claude, and DeepSeek can deliberate live and synthesize a unified consensus here.`;

  return {
    judge: 'AfriVertex Council Preview Engine',
    simulated: true,
    agreements,
    disagreements,
    uncertainties,
    finalAnswer: cleanRoboticPhrasing(primaryContextText)
  };
}

module.exports = {
  CORE_COUNCIL_MEMBERS,
  runMultiAICouncil
};
