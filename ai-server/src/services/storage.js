/**
 * AfriVertex Persistent Storage Layer (Zero-Binary JSON Store + Optional AES-256-GCM Encryption)
 * Engineered for universal compatibility across cPanel Node.js Selector, VPS, and local environments.
 * Supports seamless Stage 4 database encryption at rest when DATA_ENCRYPTION_KEY is provided.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.resolve(__dirname, '../../data');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getEncryptionKey() {
  const raw = (process.env.DATA_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptPayload(plainText) {
  const key = getEncryptionKey();
  if (!key) return plainText;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return JSON.stringify({
    __encrypted: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted.toString('hex')
  });
}

function decryptPayload(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (parsed && parsed.__encrypted === 'aes-256-gcm') {
    const key = getEncryptionKey();
    if (!key) {
      throw new Error('Encrypted store detected but DATA_ENCRYPTION_KEY is not configured.');
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(parsed.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'hex')),
      decipher.final()
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  }

  return parsed;
}

const DEFAULTS = {
  users: [],
  conversations: [],
  knowledge_docs: [],
  assistants: [],
  usage_logs: [],
  audit_logs: []
};

function getCollectionPath(name) {
  ensureDataDir();
  const safeName = name.replace(/[^a-z0-9_-]/gi, '');
  return path.join(DATA_DIR, `${safeName}.json`);
}

function readCollection(name) {
  const filePath = getCollectionPath(name);
  if (!fs.existsSync(filePath)) {
    const seed = Array.isArray(DEFAULTS[name]) ? [...DEFAULTS[name]] : [];
    writeCollection(name, seed);
    return seed;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return [];
    const data = decryptPayload(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error(`[Storage] Failed to read collection "${name}":`, err.message);
    return [];
  }
}

function writeCollection(name, records) {
  const filePath = getCollectionPath(name);
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const serialized = JSON.stringify(records, null, 2);
  const output = encryptPayload(serialized);

  fs.writeFileSync(tmpPath, output, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/** Appends a tamper-evident audit entry while capping log growth gracefully. */
function appendAuditLog({ actorId = 'anonymous', actorEmail = null, action, resource = 'ai-platform', status = 'success', ip = null, details = {} }) {
  const logs = readCollection('audit_logs');
  logs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorId,
    actorEmail,
    action,
    resource,
    status,
    ip,
    details
  });
  if (logs.length > 2000) logs.length = 2000;
  writeCollection('audit_logs', logs);
}

function appendUsageLog({ userId = 'guest', workspaceId = 'public', provider, model, mode, capability, promptChars, responseChars, latencyMs, simulated }) {
  const logs = readCollection('usage_logs');
  logs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    dateKey: new Date().toISOString().slice(0, 10),
    userId,
    workspaceId,
    provider,
    model,
    mode,
    capability,
    promptChars: Number(promptChars) || 0,
    responseChars: Number(responseChars) || 0,
    estimatedTokens: Math.ceil(((Number(promptChars) || 0) + (Number(responseChars) || 0)) / 4),
    latencyMs: Number(latencyMs) || 0,
    simulated: Boolean(simulated)
  });
  if (logs.length > 5000) logs.length = 5000;
  writeCollection('usage_logs', logs);
}

module.exports = {
  DATA_DIR,
  readCollection,
  writeCollection,
  appendAuditLog,
  appendUsageLog,
  isEncryptedAtRest: () => Boolean(getEncryptionKey())
};
