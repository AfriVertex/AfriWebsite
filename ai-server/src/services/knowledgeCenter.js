/**
 * AfriVertex Knowledge Center & Business AI Manager
 * Provides grounded Retrieval-Augmented Generation (RAG) across:
 *   1. Official AfriVertex Solutions Knowledge Base
 *   2. Business-uploaded company documents, policies, manuals & datasets
 *   3. Custom Business AI Assistant profiles scoped to approved collections
 */

'use strict';

const crypto = require('crypto');
const { readCollection, writeCollection } = require('./storage');

const BUILTIN_DOCS = [
  {
    id: 'builtin-afrivertex-overview',
    workspaceId: 'public',
    collection: 'AfriVertex Core Knowledge',
    title: 'AfriVertex Solutions Overview & Global Engineering HQ',
    sourceType: 'official',
    createdAt: '2026-11-28T00:00:00.000Z',
    content: [
      'AfriVertex Solutions is a premier technology and digital transformation enterprise headquartered in Monrovia, Liberia, serving organizations across Liberia, West Africa, and global markets.',
      'Core capabilities include: Enterprise Website Development (Next.js, TypeScript, WebGL, Node.js, headless CMS), Mobile App Development (iOS, Android, Flutter with offline-first synchronization), Branding Services & UI/UX Design Systems, Data Development & AI (Apache Kafka, Snowflake, Apache Iceberg, vector stores, business intelligence), 24/7 Tech Support & Site Reliability Engineering (SRE), and Enterprise Cloud Transformation (AWS, Azure, Kubernetes, multi-region failover).',
      'Direct contact channels: Enterprise inquiries email info@afrivertex.tech (automated form pipelines route to info@afrivertexsolutions.tech), 24/7 SRE Hotline +231 776 712230 and +231 881 996484, with an SLA response commitment under 4 hours and 99.98% uptime benchmarks.'
    ].join(' ')
  },
  {
    id: 'builtin-afrivertex-partners',
    workspaceId: 'public',
    collection: 'AfriVertex Strategic Partners',
    title: 'AfriVertex Verified Corporate Partners in Liberia',
    sourceType: 'official',
    createdAt: '2026-11-28T00:00:00.000Z',
    content: [
      'AfriVertex Solutions serves major Liberian industry leaders:',
      '1. GEOMINING & ENVIRONMENTAL CONSULTANCY INC (Cheeseman Avenue, Airfield New Road, Sinkor, Monrovia, Liberia) — Environmental engineering, geological surveys, and mineral exploration.',
      '2. Premier Global Trust Group of Companies (John Hilary Tubman Building, 6th Street, Sinkor, Monrovia, Liberia) — Institutional asset holdings, corporate trust, and investments.',
      '3. Lealie Group of Companies (109 Ashmun & Lynch Streets, 1000 Monrovia, 10 Liberia) — Commercial conglomerate spanning multimodal logistics, air freight, maritime shipping, and trading.'
    ].join(' ')
  },
  {
    id: 'builtin-afrivertex-ai-platform',
    workspaceId: 'public',
    collection: 'AfriVertex Core Knowledge',
    title: 'AfriVertex Multi-AI Platform Architecture & Engines',
    sourceType: 'official',
    createdAt: '2026-12-02T00:00:00.000Z',
    content: [
      'AfriVertex AI blends six complementary AI engines behind a unified, security-first Node.js/Express backend controlled exclusively by AfriVertex Solutions:',
      '- ChatGPT (OpenAI): General intelligence, broad reasoning, vision, and image generation.',
      '- Claude (Anthropic): Long documents, nuanced writing, policy synthesis, and deep analysis.',
      '- DeepSeek: Technical reasoning, software engineering, and complex programming.',
      '- Google Gemini: Research, multimodal inputs, and high-context synthesis.',
      '- Perplexity: Live web research with credible source citations.',
      '- Open-Source Models (OpenRouter / Groq / Ollama): Customization, data privacy, and cost optimization.',
      'Additional platform modules include Automatic Intelligent Routing, Multi-AI Council (parallel cross-model questioning plus consensus synthesis of agreements, disagreements, and uncertainties), AfriVertex Knowledge Center (RAG over company documents), and AfriVertex Business AI (private organization assistants).'
    ].join(' ')
  }
];

const DEFAULT_ASSISTANTS = [
  {
    id: 'afrivertex-concierge',
    name: 'AfriVertex Enterprise Advisor',
    description: 'General intelligence blended across AfriVertex capabilities, software engineering, BI, and global knowledge.',
    workspaceId: 'public',
    collectionFilter: 'all',
    preferredProvider: 'auto',
    defaultTone: 'conversational',
    systemInstructions:
      'Represent AfriVertex Solutions accurately when users ask about web development, mobile apps, branding, data pipelines, cloud transformation, 24/7 support, partners, or AfriVertex services. Keep advice practical, modern, and candid.',
    builtin: true
  },
  {
    id: 'afrivertex-architect',
    name: 'Principal Software & Web Architect',
    description: 'Full-stack code generation, debugging, system architecture, SQL, security reviews, and cloud SRE.',
    workspaceId: 'public',
    collectionFilter: 'AfriVertex Core Knowledge',
    preferredProvider: 'deepseek',
    defaultTone: 'technical',
    systemInstructions:
      'Act as a Principal Systems & Software Architect at AfriVertex Solutions. Produce clean, well-structured, secure code, identify concrete edge cases, and explain architectural choices clearly.',
    builtin: true
  },
  {
    id: 'afrivertex-business-analyst',
    name: 'AfriVertex Business & Financial Analyst',
    description: 'Business intelligence, unit economics, market strategy, RFP proposals, and executive summaries.',
    workspaceId: 'public',
    collectionFilter: 'all',
    preferredProvider: 'claude',
    defaultTone: 'executive',
    systemInstructions:
      'Act as an Enterprise Business Intelligence & Strategy Director. Focus on financial soundness, operational clarity, measurable KPIs, risk mitigation, and African & global commercial realities.',
    builtin: true
  },
  {
    id: 'afrivertex-research-desk',
    name: 'AfriVertex Research & Fact Desk',
    description: 'Credible reference synthesis, comparative analysis, and verified web/knowledge research.',
    workspaceId: 'public',
    collectionFilter: 'all',
    preferredProvider: 'perplexity',
    defaultTone: 'conversational',
    systemInstructions:
      'Prioritize verification, transparent source citations, and clear separation between confirmed facts and open questions.',
    builtin: true
  }
];

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'to', 'of', 'in', 'with',
  'by', 'from', 'as', 'that', 'this', 'it', 'be', 'are', 'was', 'were', 'how', 'what', 'when',
  'where', 'who', 'why', 'can', 'could', 'should', 'would', 'do', 'does', 'did', 'about', 'me', 'us',
  'tell', 'please', 'explain', 'give', 'find', 'search', 'latest', 'current', 'today', 'your'
]);

const BRAND_INTENT_REGEX = /\b(afrivertex|afriattend|geomining|premier global trust|lealie|sinkor|231776712230|231881996484|afrivertexsolutions|our company|your company|your services|your partners|your headquarters|your contact|this website|our website)\b/i;

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function splitIntoChunks(text, chunkSize = 750, overlap = 120) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + chunkSize);
    if (end < clean.length) {
      const lastPeriod = clean.lastIndexOf('.', end);
      const lastNewline = clean.lastIndexOf('\n', end);
      const breakPoint = Math.max(lastPeriod, lastNewline);
      if (breakPoint > start + Math.floor(chunkSize * 0.45)) {
        end = breakPoint + 1;
      }
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks.filter(Boolean);
}

function listKnowledgeDocs({ workspaceId = 'public', includePublic = true } = {}) {
  const customDocs = readCollection('knowledge_docs');
  const allowedCustom = customDocs.filter(
    (doc) => doc.workspaceId === workspaceId || (includePublic && doc.workspaceId === 'public')
  );
  return [...BUILTIN_DOCS, ...allowedCustom];
}

function addKnowledgeDoc({ title, content, collection = 'Company Policies & Manuals', sourceType = 'upload', workspaceId = 'public', ownerId = null }) {
  const trimmedTitle = String(title || '').trim();
  const trimmedContent = String(content || '').trim();
  if (!trimmedTitle || !trimmedContent) {
    throw new Error('Document title and content are required.');
  }
  if (trimmedContent.length > 500000) {
    throw new Error('Document exceeds 500KB text limit per entry. Split large manuals into sections.');
  }

  const docs = readCollection('knowledge_docs');
  const doc = {
    id: crypto.randomUUID(),
    workspaceId,
    ownerId,
    collection: String(collection || 'General Knowledge').trim(),
    title: trimmedTitle,
    sourceType,
    charCount: trimmedContent.length,
    chunkCount: splitIntoChunks(trimmedContent).length,
    content: trimmedContent,
    createdAt: new Date().toISOString()
  };

  docs.unshift(doc);
  writeCollection('knowledge_docs', docs);
  return {
    id: doc.id,
    workspaceId: doc.workspaceId,
    collection: doc.collection,
    title: doc.title,
    sourceType: doc.sourceType,
    charCount: doc.charCount,
    chunkCount: doc.chunkCount,
    createdAt: doc.createdAt
  };
}

function deleteKnowledgeDoc(docId, user) {
  const docs = readCollection('knowledge_docs');
  const idx = docs.findIndex((d) => d.id === docId);
  if (idx === -1) return false;
  const target = docs[idx];
  if (user && user.role !== 'admin' && target.ownerId && target.ownerId !== user.id) {
    throw new Error('You do not have permission to delete this document.');
  }
  docs.splice(idx, 1);
  writeCollection('knowledge_docs', docs);
  return true;
}

/**
 * Searches official AfriVertex + authorized business docs and returns top matching excerpts.
 * Prevents official website bios from hijacking general world/internet queries.
 */
function searchKnowledge(query, { workspaceId = 'public', collectionFilter = 'all', limit = 4 } = {}) {
  const uniqueTokens = [...new Set(tokenize(query))];
  if (uniqueTokens.length === 0) return [];

  const lowerQuery = String(query || '').toLowerCase();
  const hasBrandIntent = BRAND_INTENT_REGEX.test(lowerQuery);

  const docs = listKnowledgeDocs({ workspaceId, includePublic: true }).filter((doc) => {
    if (!collectionFilter || collectionFilter === 'all') return true;
    return doc.collection.toLowerCase() === String(collectionFilter).toLowerCase();
  });

  const scored = [];

  for (const doc of docs) {
    // Only consider official website bio docs if the user asks about AfriVertex, its HQ, partners, or services
    if (doc.sourceType === 'official' && !hasBrandIntent) {
      continue;
    }

    const chunks = splitIntoChunks(doc.content);
    for (const chunk of chunks) {
      const lowerChunk = chunk.toLowerCase();
      const lowerTitle = doc.title.toLowerCase();

      let score = 0;
      let matchedTokens = 0;
      for (const tok of uniqueTokens) {
        let matched = false;
        if (lowerTitle.includes(tok)) {
          score += 3.5;
          matched = true;
        }
        const hits = lowerChunk.split(tok).length - 1;
        if (hits > 0) {
          score += Math.min(hits, 4) * 1.5;
          matched = true;
        }
        if (matched) matchedTokens++;
      }

      if (lowerQuery.length >= 6 && lowerChunk.includes(lowerQuery)) {
        score += 5;
      }

      const minScore = doc.sourceType === 'official' ? 4.5 : 2.5;
      if (score >= minScore && matchedTokens >= 1) {
        scored.push({
          docId: doc.id,
          title: doc.title,
          collection: doc.collection,
          sourceType: doc.sourceType,
          score: Number(score.toFixed(2)),
          excerpt: chunk
        });
      }
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function listAssistants({ workspaceId = 'public' } = {}) {
  const custom = readCollection('assistants').filter(
    (a) => a.workspaceId === workspaceId || a.workspaceId === 'public'
  );
  return [...DEFAULT_ASSISTANTS, ...custom];
}

function getAssistantById(assistantId, { workspaceId = 'public' } = {}) {
  const all = listAssistants({ workspaceId });
  return all.find((a) => a.id === assistantId) || all[0];
}

function createAssistant({ name, description, collectionFilter = 'all', preferredProvider = 'auto', defaultTone = 'conversational', systemInstructions, workspaceId = 'public', ownerId = null }) {
  const cleanName = String(name || '').trim();
  const cleanInstructions = String(systemInstructions || '').trim();
  if (!cleanName || !cleanInstructions) {
    throw new Error('Assistant name and behavior instructions are required.');
  }

  const assistants = readCollection('assistants');
  const item = {
    id: `biz-${crypto.randomBytes(4).toString('hex')}`,
    name: cleanName,
    description: String(description || 'Custom private Business AI assistant').trim(),
    workspaceId,
    ownerId,
    collectionFilter: String(collectionFilter || 'all').trim(),
    preferredProvider: String(preferredProvider || 'auto').trim(),
    defaultTone: String(defaultTone || 'conversational').trim(),
    systemInstructions: cleanInstructions,
    builtin: false,
    createdAt: new Date().toISOString()
  };

  assistants.unshift(item);
  writeCollection('assistants', assistants);
  return item;
}

module.exports = {
  BUILTIN_DOCS,
  DEFAULT_ASSISTANTS,
  listKnowledgeDocs,
  addKnowledgeDoc,
  deleteKnowledgeDoc,
  searchKnowledge,
  listAssistants,
  getAssistantById,
  createAssistant
};
