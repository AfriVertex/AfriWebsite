/**
 * Honest Starter Preview Responder
 * Used ONLY when the selected provider's API key has not yet been configured in ai-server/.env.
 * Demonstrates intelligent routing, AfriVertex Knowledge Center RAG, document analysis,
 * and human-centered style while transparently stating that live provider activation needs API keys.
 */

'use strict';

function generatePreviewResponse({
  providerInfo,
  routing,
  prompt,
  knowledgeContext = [],
  documentText = '',
  assistant = null
}) {
  const cleanPrompt = String(prompt || '').trim();
  const sections = [];

  if (knowledgeContext.length > 0) {
    sections.push(
      `Based on AfriVertex's verified Knowledge Center records, here is what applies directly to your request:`,
      ...knowledgeContext.slice(0, 3).map((item) => `- **${item.title}**: ${item.excerpt}`)
    );
  } else if (documentText && documentText.trim().length > 0) {
    const wordCount = documentText.trim().split(/\s+/).length;
    const previewSnippet = documentText.trim().slice(0, 280).replace(/\s+/g, ' ');
    sections.push(
      `I received your attached document (${wordCount} words). Opening excerpt: "${previewSnippet}${documentText.length > 280 ? '...' : ''}".`,
      `Once **${providerInfo.name}** (${providerInfo.apiKeyEnv}) is configured on the Express backend, this full document will be synthesized by **${providerInfo.name}** using your chosen tone.`
    );
  } else {
    sections.push(
      `Your request ("${cleanPrompt.slice(0, 140)}${cleanPrompt.length > 140 ? '...' : ''}") was routed to **${providerInfo.name}** (${providerInfo.role}).`,
      `I currently have direct access to AfriVertex's built-in knowledge base (services, Monrovia HQ, SLA standards, and Liberian enterprise partners) as well as any company documents uploaded to the Knowledge Center.`
    );
  }

  sections.push(
    `**Activation Note:** ${providerInfo.name} is running in Starter Preview Mode because \`${providerInfo.apiKeyEnv}\` is not yet set in \`ai-server/.env\`. Add your provider key(s) in \`ai-server/.env\` and restart the Node.js server to unlock full live answers across general knowledge, coding, research, and multimodal analysis.`
  );

  if (assistant && !assistant.builtin) {
    sections.push(`Active Business AI profile: **${assistant.name}** (Collection scope: ${assistant.collectionFilter}).`);
  }

  return {
    text: sections.join('\n\n'),
    citations: knowledgeContext.map((k) => `${k.title} (${k.collection})`),
    modelUsed: `${providerInfo.defaultModel} (Starter Preview)`,
    simulated: true,
    routingReason: routing.reason
  };
}

module.exports = { generatePreviewResponse };
