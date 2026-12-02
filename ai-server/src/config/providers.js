/**
 * AfriVertex Multi-AI Provider Registry & Capability Matrix
 * Keeps provider metadata, default models, and runtime key configuration checks centralized.
 */

'use strict';

function isLocalUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|::1)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

function getProviderConfigs() {
  const openSourceBaseUrl = process.env.OPENSOURCE_BASE_URL || 'https://openrouter.ai/api/v1';
  const openSourceKey = (process.env.OPENSOURCE_API_KEY || '').trim();

  return {
    openai: {
      id: 'openai',
      name: 'ChatGPT',
      vendor: 'OpenAI',
      role: 'General intelligence, reasoning and assistance',
      strengths: ['General intelligence', 'Clear reasoning', 'Executive writing', 'Vision', 'Image generation'],
      defaultModel: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      imageModel: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
      apiKeyEnv: 'OPENAI_API_KEY',
      configured: Boolean((process.env.OPENAI_API_KEY || '').trim()),
      supportsVision: true,
      supportsImageGen: true,
      supportsCitations: false
    },
    anthropic: {
      id: 'anthropic',
      name: 'Claude',
      vendor: 'Anthropic',
      role: 'Long documents, writing and analysis',
      strengths: ['Long document synthesis', 'Nuanced communication', 'Policy & legal review', 'Deep analysis'],
      defaultModel: process.env.ANTHROPIC_MODEL || 'claude-3-7-sonnet-latest',
      apiKeyEnv: 'ANTHROPIC_API_KEY',
      configured: Boolean((process.env.ANTHROPIC_API_KEY || '').trim()),
      supportsVision: true,
      supportsImageGen: false,
      supportsCitations: false
    },
    deepseek: {
      id: 'deepseek',
      name: 'DeepSeek',
      vendor: 'DeepSeek',
      role: 'Technical reasoning and programming',
      strengths: ['Web & full-stack code', 'Algorithms & SQL', 'Technical debugging', 'Architecture design'],
      defaultModel: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      configured: Boolean((process.env.DEEPSEEK_API_KEY || '').trim()),
      supportsVision: false,
      supportsImageGen: false,
      supportsCitations: false
    },
    gemini: {
      id: 'gemini',
      name: 'Google Gemini',
      vendor: 'Google',
      role: 'Research, multimodal tasks and ecosystem intelligence',
      strengths: ['Multimodal images & spreadsheets', 'Large context analysis', 'Structured data & BI'],
      defaultModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      apiKeyEnv: 'GEMINI_API_KEY',
      configured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      supportsVision: true,
      supportsImageGen: false,
      supportsCitations: false
    },
    perplexity: {
      id: 'perplexity',
      name: 'Perplexity',
      vendor: 'Perplexity AI',
      role: 'Web research and sourced answers',
      strengths: ['Real-time web search', 'Verified URL citations', 'Market & news intelligence'],
      defaultModel: process.env.PERPLEXITY_MODEL || 'sonar-pro',
      apiKeyEnv: 'PERPLEXITY_API_KEY',
      configured: Boolean((process.env.PERPLEXITY_API_KEY || '').trim()),
      supportsVision: false,
      supportsImageGen: false,
      supportsCitations: true
    },
    opensource: {
      id: 'opensource',
      name: 'Open-Source',
      vendor: 'OpenRouter / Groq / Ollama',
      role: 'Customization, privacy and cost optimization',
      strengths: ['Data sovereignty', 'Cost optimization', 'Self-hosted Ollama / Llama / Mistral support'],
      defaultModel: process.env.OPENSOURCE_MODEL || 'meta-llama/llama-3.3-70b-instruct',
      baseUrl: openSourceBaseUrl,
      apiKeyEnv: 'OPENSOURCE_API_KEY',
      configured: Boolean(openSourceKey || isLocalUrl(openSourceBaseUrl)),
      supportsVision: false,
      supportsImageGen: false,
      supportsCitations: false
    }
  };
}

/** Returns public-safe provider metadata (never includes secrets or keys). */
function getPublicProvidersSummary() {
  const configs = getProviderConfigs();
  return Object.values(configs).map((p) => ({
    id: p.id,
    name: p.name,
    vendor: p.vendor,
    role: p.role,
    strengths: p.strengths,
    model: p.defaultModel,
    configured: p.configured,
    supportsVision: p.supportsVision,
    supportsImageGen: p.supportsImageGen,
    supportsCitations: p.supportsCitations
  }));
}

module.exports = {
  getProviderConfigs,
  getPublicProvidersSummary,
  isLocalUrl
};
