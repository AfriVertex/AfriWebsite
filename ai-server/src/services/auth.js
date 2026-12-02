/**
 * AfriVertex Identity, Ownership & Access Control Service
 * Zero external dependencies: PBKDF2-HMAC-SHA256 password hashing + HMAC-SHA256 JWT tokens.
 */

'use strict';

const crypto = require('crypto');
const { readCollection, writeCollection, appendAuditLog } = require('./storage');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecret() {
  const envSecret = (process.env.JWT_SECRET || '').trim();
  if (envSecret && !envSecret.startsWith('CHANGE_ME')) {
    return envSecret;
  }
  // Ephemeral fallback warning for local preview (keeps tokens valid within same process)
  if (!global.__AFV_EPHEMERAL_SECRET__) {
    global.__AFV_EPHEMERAL_SECRET__ = crypto.randomBytes(32).toString('hex');
    console.warn('[Auth] Using ephemeral JWT secret. Set JWT_SECRET in ai-server/.env for persistent production sessions.');
  }
  return global.__AFV_EPHEMERAL_SECRET__;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padLen = (4 - (str.length % 4)) % 4;
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 32, 'sha256').toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, expectedHex] = String(stored || '').split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.pbkdf2Sync(String(password), salt, 120000, 32, 'sha256');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function signToken(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({
    ...payload,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS
  }));
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(base64UrlDecode(body));
    if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    organization: user.organization || 'AfriVertex Guest Workspace',
    role: user.role,
    plan: user.plan,
    dailyLimit: user.dailyLimit,
    preferences: user.preferences || {},
    createdAt: user.createdAt
  };
}

function bootstrapAdminUser() {
  const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const password = (process.env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
  const name = (process.env.ADMIN_BOOTSTRAP_NAME || 'AfriVertex Administrator').trim();

  if (!email || !password || password.startsWith('CHANGE_ME')) {
    return;
  }

  const users = readCollection('users');
  if (users.some((u) => u.email === email)) {
    return;
  }

  const adminUser = {
    id: crypto.randomUUID(),
    name,
    email,
    organization: 'AfriVertex Solutions HQ',
    passwordHash: hashPassword(password),
    role: 'admin',
    plan: 'enterprise',
    dailyLimit: 5000,
    preferences: {
      tone: 'conversational',
      language: 'English',
      humanizePolish: true,
      preferredProvider: 'auto'
    },
    createdAt: new Date().toISOString()
  };

  users.push(adminUser);
  writeCollection('users', users);
  appendAuditLog({
    actorId: adminUser.id,
    actorEmail: adminUser.email,
    action: 'admin.bootstrap',
    resource: 'users',
    details: { organization: adminUser.organization }
  });
}

function attachUserIfPresent(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const claims = verifyToken(token);
    if (claims && claims.sub) {
      const users = readCollection('users');
      const found = users.find((u) => u.id === claims.sub);
      if (found) {
        req.user = found;
      }
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to your AfriVertex account.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator permission required.' });
  }
  next();
}

function checkUserDailyQuota(user) {
  const dateKey = new Date().toISOString().slice(0, 10);
  const logs = readCollection('usage_logs');

  if (!user) {
    // Guest access quota check by public identifier
    return { allowed: true, usedToday: 0, limit: Number(process.env.FREE_TIER_DAILY_LIMIT || 25) };
  }

  const limit = Number(user.dailyLimit || (user.plan === 'enterprise' ? 5000 : user.plan === 'pro' ? 500 : 25));
  const usedToday = logs.filter((l) => l.userId === user.id && l.dateKey === dateKey).length;
  return {
    allowed: usedToday < limit,
    usedToday,
    limit
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  sanitizeUser,
  bootstrapAdminUser,
  attachUserIfPresent,
  requireAuth,
  requireAdmin,
  checkUserDailyQuota
};
