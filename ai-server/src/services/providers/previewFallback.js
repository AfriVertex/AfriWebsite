/**
 * Live Web-Grounded Fallback Responder
 * Runs when a provider's paid LLM API key is not configured yet in ai-server/.env.
 * Combines live internet search results (Wikipedia, DuckDuckGo, Google News, StackOverflow,
 * OpenAlex, Hacker News) with Knowledge Center docs (when specifically relevant) so the AI
 * gives real, accurate, sourced answers across the entire internet instead of static website copy.
 */

'use strict';

const { formatWebSearchSynthesis } = require('../webSearch');

function generatePreviewResponse({
  providerInfo,
  routing,
  prompt,
  knowledgeContext = [],
  webSearch = null,
  documentText = '',
  assistant = null
}) {
  const sections = [];
  const citations = [];

  if (documentText && documentText.trim().length > 0) {
    const wordCount = documentText.trim().split(/\s+/).length;
    const previewSnippet = documentText.trim().slice(0, 320).replace(/\s+/g, ' ');
    sections.push(
      `Analyzed your attached document (${wordCount} words). Opening excerpt: "${previewSnippet}${documentText.length > 320 ? '...' : ''}".`,
      `Set \`${providerInfo.apiKeyEnv}\` in \`ai-server/.env\` for full **${providerInfo.name}** multi-page synthesis and custom rewriting.`
    );
  } else if (knowledgeContext.length > 0) {
    sections.push(
      ...knowledgeContext.slice(0, 3).map((item) => `**${item.title}**: ${item.excerpt}`)
    );
    knowledgeContext.forEach((k) => citations.push({ title: `${k.title} (${k.collection})`, url: '#ai-studio', source: 'Knowledge Center' }));
  }

  if (webSearch && ((webSearch.results && webSearch.results.length > 0) || webSearch.directAnswer)) {
    sections.push(formatWebSearchSynthesis({ prompt, webSearch, providerName: providerInfo.name }));
    for (const cite of webSearch.citations || []) {
      citations.push(cite);
    }
  } else if (sections.length === 0) {
    sections.push(
      `No instant web extract matched "${String(prompt || '').slice(0, 120)}" cleanly. Connect \`${providerInfo.apiKeyEnv}\` in \`ai-server/.env\` (and optional \`TAVILY_API_KEY\` or \`SERPER_API_KEY\` for deep web indexing) to unlock full conversational answers via **${providerInfo.name}**.`
    );
  }

  if (assistant && !assistant.builtin) {
    sections.push(`Active Business AI profile: **${assistant.name}** (Collection scope: ${assistant.collectionFilter}).`);
  }

  return {
    text: sections.join('\n\n'),
    citations,
    modelUsed: `${providerInfo.defaultModel} (Live Web Search)`,
    simulated: true,
    routingReason: routing.reason
  };
}

module.exports = { generatePreviewResponse };
