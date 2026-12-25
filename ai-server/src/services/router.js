/**
 * AfriVertex Intelligent Model Router
 * Classifies prompt intent, capability domain, attachments, and privacy requirements,
 * then automatically chooses the strongest AI engine (with smart fallback if keys vary).
 */

'use strict';

const { getProviderConfigs } = require('../config/providers');

const CAPABILITY_RULES = [
  {
    capability: 'coding',
    preferredOrder: ['deepseek', 'openai', 'anthropic', 'gemini', 'opensource'],
    reason: 'Technical reasoning, software engineering, and code synthesis match DeepSeek strengths.',
    keywords: /\b(code|javascript|typescript|python|react|next\.?js|node\.?js|express|html|css|sql|database|api|bug|debug|error|stack trace|refactor|docker|kubernetes|git|algorithm|function|regex|cpanel)\b/i
  },
  {
    capability: 'research',
    preferredOrder: ['perplexity', 'gemini', 'openai', 'anthropic', 'deepseek'],
    reason: 'Live research, recent updates, and cited answers match Perplexity sourced search strengths.',
    keywords: /\b(latest|current|today|2025|2026|news|recent|source|sources|citation|cite|market trend|statistics|competitor|regulation|law|search the web|fact check|verify)\b/i
  },
  {
    capability: 'documents',
    preferredOrder: ['anthropic', 'gemini', 'openai', 'opensource', 'deepseek'],
    reason: 'Long document analysis, policy review, and clear structured writing match Claude strengths.',
    keywords: /\b(summarize|summary|document|policy|contract|manual|proposal|rfp|whitepaper|essay|rewrite|humanize|report draft|proofread|memo|article|blog|legal|agreement)\b/i
  },
  {
    capability: 'business',
    preferredOrder: ['anthropic', 'openai', 'perplexity', 'gemini', 'deepseek'],
    reason: 'Business intelligence, financial analysis, and strategic advisory match Claude & ChatGPT reasoning.',
    keywords: /\b(revenue|profit|margin|roi|forecast|financial|budget|cash flow|valuation|kpi|strategy|swot|business plan|pricing|enterprise|investor|procurement|africa market|liberian economy)\b/i
  },
  {
    capability: 'data',
    preferredOrder: ['gemini', 'deepseek', 'openai', 'anthropic', 'opensource'],
    reason: 'Data tables, metrics analysis, and structured quantitative reporting match Gemini & DeepSeek.',
    keywords: /\b(csv|json|dataset|spreadsheet|excel|table|analytics|chart|metrics|correlation|variance|clean data|sql query|bi dashboard|pipeline|kafka|snowflake)\b/i
  },
  {
    capability: 'troubleshooting',
    preferredOrder: ['deepseek', 'openai', 'anthropic', 'gemini', 'opensource'],
    reason: 'Systematic root-cause technical troubleshooting matches DeepSeek & ChatGPT diagnostics.',
    keywords: /\b(troubleshoot|fix|broken|crash|502|500|403|404|cors|ssl|dns|server down|not working|latency|timeout|memory leak|failing)\b/i
  }
];

/**
 * Resolves the optimal capability tag and target engine for a prompt + context.
 */
function selectModel({
  prompt = '',
  requestedProvider = 'auto',
  capabilityHint = 'auto',
  hasImage = false,
  documentText = '',
  privacyMode = false,
  assistant = null
}) {
  const configs = getProviderConfigs();
  const text = `${prompt}\n${documentText || ''}`;

  // Determine effective capability
  let capability = capabilityHint && capabilityHint !== 'auto' ? capabilityHint : 'general';
  let routingReason = 'Balanced general reasoning and natural communication match ChatGPT.';
  let candidateOrder = ['openai', 'anthropic', 'gemini', 'deepseek', 'perplexity', 'opensource'];

  // 1. Privacy / local sovereign priority
  if (privacyMode) {
    capability = capability === 'general' ? 'general' : capability;
    candidateOrder = ['opensource', 'anthropic', 'openai', 'deepseek', 'gemini', 'perplexity'];
    routingReason = 'Privacy & data-sovereignty preference prioritizes configurable open-source models.';
  } else if (hasImage) {
    // 2. Multimodal Vision takes precedence
    capability = 'image';
    candidateOrder = ['gemini', 'openai', 'anthropic'];
    routingReason = 'Multimodal image input automatically selects vision-capable engines (Gemini / ChatGPT / Claude).';
  } else {
    // 3. Evaluate explicit capability hint OR detect via keyword match
    const matchedRule =
      CAPABILITY_RULES.find((r) => r.capability === capability) ||
      CAPABILITY_RULES.find((r) => r.keywords.test(text));

    if (matchedRule) {
      capability = matchedRule.capability;
      candidateOrder = matchedRule.preferredOrder;
      routingReason = matchedRule.reason;
    } else if ((documentText && documentText.length > 3500) || prompt.length > 2500) {
      capability = 'documents';
      candidateOrder = ['anthropic', 'gemini', 'openai', 'opensource', 'deepseek'];
      routingReason = 'Long-context input automatically selects Claude / Gemini long-document strengths.';
    }
  }

  // Manual override if user picked a specific engine (not "auto" or "council")
  if (requestedProvider && requestedProvider !== 'auto' && requestedProvider !== 'council' && configs[requestedProvider]) {
    const manual = configs[requestedProvider];
    return {
      selectedProvider: manual.id,
      providerInfo: manual,
      capability,
      selectionMode: 'manual',
      reason: `User explicitly selected ${manual.name} (${manual.role}).`,
      fallbackApplied: false
    };
  }

  // If active Business AI assistant specifies a non-auto preference and user chose Auto
  if (assistant && assistant.preferredProvider && assistant.preferredProvider !== 'auto' && configs[assistant.preferredProvider]) {
    const pref = configs[assistant.preferredProvider];
    if (pref.configured || !hasImage) {
      candidateOrder = [pref.id, ...candidateOrder.filter((id) => id !== pref.id)];
      routingReason = `Business AI profile "${assistant.name}" recommends ${pref.name}. ${routingReason}`;
    }
  }

  // Pick the first configured provider along candidateOrder; if none are configured yet, return primary recommended engine for Preview mode
  const firstConfigured = candidateOrder.find((id) => configs[id] && configs[id].configured);
  const chosenId = firstConfigured || candidateOrder[0];
  const fallbackApplied = Boolean(firstConfigured && firstConfigured !== candidateOrder[0]);

  if (fallbackApplied) {
    routingReason += ` Routed to ${configs[chosenId].name} because ${configs[candidateOrder[0]].name} API key is not configured yet.`;
  } else if (!configs[chosenId].configured) {
    routingReason += ` Currently running in Starter Preview Mode until ${configs[chosenId].apiKeyEnv} is set in ai-server/.env.`;
  }

  return {
    selectedProvider: chosenId,
    providerInfo: configs[chosenId],
    capability,
    selectionMode: 'auto',
    reason: routingReason,
    fallbackApplied
  };
}

module.exports = {
  selectModel
};
