/**
 * AfriVertex Multi-AI Server Automated Verification Tests
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Use isolated temp directory for tests so live workspace data isn't polluted
const { DATA_DIR } = require('../src/services/storage');
const { selectModel } = require('../src/services/router');
const { cleanRoboticPhrasing, buildHumanizedSystemPrompt } = require('../src/services/humanizer');
const { searchKnowledge } = require('../src/services/knowledgeCenter');
const { optimizeSearchQuery, evaluateSafeMath, computeRelevanceBoost } = require('../src/services/webSearch');
const { createApp } = require('../src/server');

test('Router selects DeepSeek for programming tasks and Perplexity for sourced web research', () => {
  const codeRoute = selectModel({ prompt: 'Debug my Node.js Express API authentication middleware' });
  assert.equal(codeRoute.capability, 'coding');
  assert.equal(codeRoute.selectedProvider, 'deepseek');

  const researchRoute = selectModel({ prompt: 'Search the web for the latest 2026 renewable energy statistics with citations' });
  assert.equal(researchRoute.capability, 'research');
  assert.equal(researchRoute.selectedProvider, 'perplexity');

  const privacyRoute = selectModel({ prompt: 'Summarize our internal budget', privacyMode: true });
  assert.equal(privacyRoute.selectedProvider, 'opensource');
});

test('Humanizer strips robotic boilerplate openers while preserving code blocks untouched', () => {
  const raw = [
    'Certainly! I would be happy to help you with that.',
    '',
    'In today\'s fast-paced digital world, clean separation of concerns matters.',
    '',
    '```javascript',
    'const x = "Certainly! Keep code exact";',
    '```'
  ].join('\n');

  const cleaned = cleanRoboticPhrasing(raw);
  assert.ok(!cleaned.startsWith('Certainly!'), 'Robotic opener should be removed');
  assert.ok(!cleaned.includes('fast-paced digital world'), 'Robotic cliché should be removed');
  assert.ok(cleaned.includes('const x = "Certainly! Keep code exact";'), 'Code block must stay unmodified');

  const sys = buildHumanizedSystemPrompt({
    tone: 'executive',
    language: 'French',
    webResults: [{ title: 'Test Web Fact', source: 'Wikipedia', url: 'https://en.wikipedia.org', snippet: 'Verified web detail.' }]
  });
  assert.ok(sys.includes('French'));
  assert.ok(sys.includes('Live Internet Search Grounding'));
  assert.ok(sys.includes('Important Scope Rule'));
});

test('Knowledge Center retrieves AfriVertex docs only for AfriVertex queries and ignores unrelated world questions', () => {
  const brandHits = searchKnowledge('Where is AfriVertex headquarters and who are the partners like GEOMINING?');
  assert.ok(brandHits.length > 0, 'Should match built-in AfriVertex docs');
  const combined = brandHits.map((h) => h.excerpt).join(' ');
  assert.ok(combined.includes('Monrovia, Liberia'));

  const worldQuestionHits = searchKnowledge('What is photosynthesis in plant biology?');
  assert.equal(worldQuestionHits.length, 0, 'General biology query must not return AfriVertex website bio');

  const aiWorldHits = searchKnowledge('How does transformer attention work in artificial intelligence?');
  assert.equal(aiWorldHits.length, 0, 'General AI question must not be hijacked by AfriVertex website bio');
});

test('WebSearch query optimizer, safe calculator, and relevance filter work accurately', () => {
  const q1 = optimizeSearchQuery('Can you tell me about the President of Liberia?');
  assert.ok(!q1.toLowerCase().startsWith('can you'), 'Should strip polite conversational prefix');
  assert.ok(q1.includes('President of Liberia'));

  const q2 = optimizeSearchQuery('Please explain what is photosynthesis?');
  assert.ok(!q2.toLowerCase().startsWith('please'), 'Should strip conversational filler');
  assert.ok(q2.toLowerCase().includes('photosynthesis'));

  const math = evaluateSafeMath('What is 25 * 4 + 10?');
  assert.ok(math);
  assert.equal(math.result, 110);
  assert.equal(evaluateSafeMath('Who is president of Liberia?'), null);

  // Off-topic movie "Lord of War" must be rejected for "start business Liberia"
  const irrelevantWiki = {
    source: 'Wikipedia Encyclopedia',
    title: 'Lord of War',
    snippet: 'A crime film starring Nicolas Cage partially set in Liberia.',
    priority: 8.1
  };
  assert.equal(
    computeRelevanceBoost(irrelevantWiki, ['start', 'business', 'liberia']),
    -1,
    'Irrelevant Wikipedia hit should be filtered out'
  );

  // Live news for Liberia today should boost news items strongly
  const liveNews = {
    source: 'Live News (FrontPageAfrica)',
    title: 'Liberia Launches New Infrastructure Program',
    snippet: 'Published Dec 2026.',
    priority: 8.5
  };
  assert.ok(
    computeRelevanceBoost(liveNews, ['news', 'liberia'], { newsIntent: true }) > 10,
    'News articles should rank highest for news queries'
  );
});

test('Express API server handles health, chat preview, council, knowledge, and auth flow', async (t) => {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  // Clean up test records after run so data/ stays spotless
  t.after(() => {
    for (const file of ['users.json', 'conversations.json', 'usage_logs.json', 'audit_logs.json']) {
      const target = path.join(DATA_DIR, file);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  });

  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.totalProviders, 6);

  const chatRes = await fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Tell me about AfriVertex services in Monrovia', useWebSearch: false })
  });
  assert.equal(chatRes.status, 200);
  const chat = await chatRes.json();
  assert.ok(chat.answer.includes('Monrovia'));
  assert.ok(Array.isArray(chat.knowledgeSources));

  // Math test runs deterministically offline too
  const mathRes = await fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Calculate 150 * 4', useWebSearch: true })
  });
  assert.equal(mathRes.status, 200);
  const mathData = await mathRes.json();
  assert.ok(mathData.answer.includes('600'));

  const councilRes = await fetch(`${baseUrl}/council`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'What is 12 * 12?', useWebSearch: true })
  });
  assert.equal(councilRes.status, 200);
  const council = await councilRes.json();
  assert.equal(council.panelResponses.length, 3);
  assert.ok(Array.isArray(council.synthesis.agreements));
  assert.ok(typeof council.synthesis.finalAnswer === 'string');

  // Auth register & protected conversation history
  const email = `smoke-${Date.now()}@test-afv.example`;
  const regRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Architect', email, password: 'StrongPassword123!' })
  });
  assert.equal(regRes.status, 201);
  const reg = await regRes.json();
  assert.ok(reg.token);

  const authedChatRes = await fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${reg.token}`
    },
    body: JSON.stringify({ prompt: 'How fast is AfriVertex support SLA?', useWebSearch: false })
  });
  assert.equal(authedChatRes.status, 200);
  const authedChat = await authedChatRes.json();
  assert.ok(authedChat.conversationId);

  const historyRes = await fetch(`${baseUrl}/conversations`, {
    headers: { Authorization: `Bearer ${reg.token}` }
  });
  assert.equal(historyRes.status, 200);
  const history = await historyRes.json();
  assert.equal(history.conversations.length, 1);
});
