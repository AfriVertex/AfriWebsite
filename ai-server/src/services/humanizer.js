/**
 * AfriVertex Human-Centered Communication Engine
 * Enforces natural, clear, conversational, well-paced prose across all AI engines
 * without compromising factual accuracy, code integrity, or verified references.
 */

'use strict';

const TONE_PROFILES = {
  conversational: {
    label: 'Natural & Conversational',
    instructions:
      'Write like an experienced, approachable senior advisor talking directly to a sharp colleague. Vary sentence lengths naturally, favor concrete examples over abstract corporate filler, and explain complex topics plainly without oversimplifying important details.'
  },
  executive: {
    label: 'Executive Brief',
    instructions:
      'Lead immediately with the bottom-line insight, use crisp decision-oriented prose, quantify trade-offs clearly, and keep recommendations pragmatic and directly actionable for leadership.'
  },
  technical: {
    label: 'Technical Architect',
    instructions:
      'Be thorough, direct, and engineering-first. Provide accurate production patterns, clear reasoning on failure modes and security, and clean annotated code without padding or small talk.'
  },
  simple: {
    label: 'Plain-English Simplifier',
    instructions:
      'Break down complicated technical or financial concepts into everyday, easy-to-follow ideas using relatable analogies while remaining completely accurate.'
  }
};

const CAPABILITY_GUIDANCE = {
  general: 'Provide helpful, accurate, broad-spectrum guidance tailored to the user question.',
  coding: 'Focus on clean, secure, production-ready website/software code, architectural rationale, edge cases, and step-by-step debugging clarity.',
  business: 'Focus on financial logic, unit economics, market strategy, governance, and structured business intelligence.',
  research: 'Present evidence carefully, cite sources transparently where available, distinguish established facts from estimates, and organize findings cleanly.',
  documents: 'Extract key decisions, risks, action items, or structured summaries faithfully from the provided document content without inventing unseen claims.',
  data: 'Identify clear patterns, anomalies, KPIs, and statistical takeaways from the provided data, and present practical reporting blocks.',
  troubleshooting: 'Diagnose root causes systematically from symptoms to fix, prioritize safest immediate mitigations first, and give verifiable check steps.',
  image: 'Analyze visual details accurately if an image is attached, or help craft detailed visual briefs/prompts.'
};

/**
 * Constructs the system prompt injected across all AI engines and assistants.
 */
function buildHumanizedSystemPrompt({
  tone = 'conversational',
  language = 'English',
  capability = 'general',
  assistant = null,
  knowledgeContext = [],
  webResults = [],
  userPreferences = {}
} = {}) {
  const toneProfile = TONE_PROFILES[tone] || TONE_PROFILES.conversational;
  const capabilityNote = CAPABILITY_GUIDANCE[capability] || CAPABILITY_GUIDANCE.general;

  const lines = [
    'You are AfriVertex AI, an all-knowledge multi-engine assistant integrated on the AfriVertex Solutions platform.',
    'Important Scope Rule: Answer ANY question across the entire world, internet knowledge, coding, science, business, news, and history directly and thoroughly. Only discuss AfriVertex Solutions or its website when the user asks about AfriVertex or its services.',
    '',
    '### Communication Standard (Human-Centered Editorial Voice)',
    `- ${toneProfile.instructions}`,
    '- Start directly with substance. Never open with robotic filler such as "Certainly!", "Sure thing!", "Great question!", "I\'d be happy to help with that", or "As an AI language model".',
    '- Avoid formulaic AI transitions and inflated clichés (avoid "delve into", "in today\'s rapidly evolving digital landscape", "leverage synergies", "tapestry of", or "it is important to note that").',
    '- Avoid repetitive closing summaries like "In conclusion, by implementing these strategies...". End naturally once the point is made, or offer one relevant next step when useful.',
    '- Mix short direct sentences with fuller explanations so the writing flows like a real person thinking clearly.',
    '- Maintain strict factual honesty: never fabricate statistics, URLs, citations, or unseen document details to sound smoother.',
    `- Respond naturally in: ${language || userPreferences.language || 'English'}.`,
    '',
    `### Task Focus (${capability})`,
    `- ${capabilityNote}`
  ];

  if (assistant && assistant.systemInstructions) {
    lines.push(
      '',
      `### Active Business AI Role: ${assistant.name}`,
      assistant.systemInstructions
    );
  }

  if (userPreferences && userPreferences.roleDescription) {
    lines.push(
      '',
      `### User Context Preference`,
      `Tailor depth for: ${userPreferences.roleDescription}`
    );
  }

  if (Array.isArray(webResults) && webResults.length > 0) {
    lines.push(
      '',
      '### Live Internet Search Grounding (Real-Time Web Results)',
      'Incorporate verified facts from these live internet results where helpful and cite relevant source URLs or titles naturally:',
      ...webResults.map(
        (item, idx) => `[Web ${idx + 1}: ${item.title} (${item.source}) | ${item.url || 'web'}]\n${item.snippet}`
      )
    );
  }

  if (Array.isArray(knowledgeContext) && knowledgeContext.length > 0) {
    lines.push(
      '',
      '### Authorized Knowledge Center Context',
      'Use these verified AfriVertex / business records when answering relevant questions, and cite the source title naturally:',
      ...knowledgeContext.map(
        (chunk, idx) => `[Knowledge ${idx + 1}: ${chunk.title} (${chunk.collection})]\n${chunk.excerpt}`
      )
    );
  }

  return lines.join('\n');
}

/**
 * Performs clean structural post-processing to strip common robotic openers/closers
 * while safely preserving fenced code blocks, tables, links, and facts.
 */
function cleanRoboticPhrasing(text) {
  if (!text || typeof text !== 'string') return '';

  // Split around fenced code blocks so code stays 100% untouched
  const segments = text.split(/(```[\s\S]*?```)/g);

  const openerPatterns = [
    /^(certainly|sure|of course|absolutely|definitely|great question|excellent question)[!,.\s]+(i('d| would) be (happy|glad|delighted) to (help|assist|explain|answer)[^.\n]*[.\n]+)?/i,
    /^(hello!?\s*)?(i'?m |as )an ai( language model)?[,.\s]+/i,
    /^here('s| is) (a |an )?(comprehensive|detailed|clear|step-by-step) (guide|overview|breakdown|answer|summary)[^:\n]*:\s*\n+/i
  ];

  const processed = segments.map((seg, index) => {
    // Odd indices are fenced code blocks
    if (index % 2 === 1) return seg;

    let clean = seg.trim();

    if (index === 0) {
      for (const rx of openerPatterns) {
        clean = clean.replace(rx, '').trim();
      }
      // Capitalize first alphabetic letter if stripped mid-sentence
      if (clean && /^[a-z]/.test(clean)) {
        clean = clean.charAt(0).toUpperCase() + clean.slice(1);
      }
    }

    // Soften overly stiff stock phrasing outside code
    clean = clean
      .replace(/\bIn today's fast-paced (digital |technological )?(world|landscape|era),?\s*/gi, '')
      .replace(/\bIt is worth noting that\s+/gi, 'Notably, ')
      .replace(/\bFurthermore,\s+it is important to note that\s+/gi, 'Also, ')
      .replace(/\n{3,}/g, '\n\n');

    return clean;
  });

  return processed.join('\n').trim();
}

module.exports = {
  TONE_PROFILES,
  CAPABILITY_GUIDANCE,
  buildHumanizedSystemPrompt,
  cleanRoboticPhrasing
};
