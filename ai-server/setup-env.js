/**
 * AfriVertex Interactive Secure .env Setup Wizard
 * Generates a cryptographic JWT_SECRET and lets you configure AI provider keys
 * locally in ai-server/.env without placing secrets into frontend JS or Git.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline/promises');

const ENV_PATH = path.join(__dirname, '.env');
const EXAMPLE_PATH = path.join(__dirname, '.env.example');

function parseEnv(raw) {
  const map = {};
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    map[key] = val;
  }
  return map;
}

function upsertEnvValue(lines, key, value) {
  let replaced = false;
  const next = lines.map((line) => {
    if (new RegExp(`^\\s*${key}\\s*=`).test(line)) {
      replaced = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!replaced) {
    next.push(`${key}=${value}`);
  }
  return next;
}

async function runWizard() {
  if (!fs.existsSync(ENV_PATH)) {
    fs.copyFileSync(EXAMPLE_PATH, ENV_PATH);
  }

  let raw = fs.readFileSync(ENV_PATH, 'utf8');
  const existing = parseEnv(raw);
  let lines = raw.split(/\r?\n/);

  if (!existing.JWT_SECRET || existing.JWT_SECRET.startsWith('CHANGE_ME')) {
    lines = upsertEnvValue(lines, 'JWT_SECRET', crypto.randomBytes(32).toString('hex'));
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\n=== AfriVertex Multi-AI Server Key Configuration ===');
  console.log('Press Enter on any line to keep existing value or skip.\n');

  const fields = [
    { key: 'OPENAI_API_KEY', label: 'OpenAI / ChatGPT API Key (sk-...)' },
    { key: 'ANTHROPIC_API_KEY', label: 'Anthropic / Claude API Key (sk-ant-...)' },
    { key: 'DEEPSEEK_API_KEY', label: 'DeepSeek API Key (sk-...)' },
    { key: 'GEMINI_API_KEY', label: 'Google Gemini API Key (AIza...)' },
    { key: 'PERPLEXITY_API_KEY', label: 'Perplexity API Key (pplx-...)' },
    { key: 'OPENSOURCE_API_KEY', label: 'OpenRouter / Groq / Open-Source Key' },
    { key: 'TAVILY_API_KEY', label: 'Tavily Whole-Web Search Key (optional)' },
    { key: 'SERPER_API_KEY', label: 'Serper Google Search Key (optional)' }
  ];

  try {
    for (const f of fields) {
      const currentStatus = existing[f.key] ? '[SET]' : '[empty]';
      const answer = (await rl.question(`${f.label} ${currentStatus}: `)).trim();
      if (answer) {
        lines = upsertEnvValue(lines, f.key, answer);
      }
    }
  } finally {
    rl.close();
  }

  fs.writeFileSync(ENV_PATH, lines.join('\n'), 'utf8');
  console.log(`\nSaved securely to ${ENV_PATH} (git-ignored).`);
  console.log('Start the server locally with: npm run start:web\n');
}

runWizard().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
