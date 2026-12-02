/**
 * AfriVertex Account, Authentication & User Preferences Routes (Stage 2)
 */

'use strict';

const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const { readCollection, writeCollection, appendAuditLog } = require('../services/storage');
const {
  hashPassword,
  verifyPassword,
  signToken,
  sanitizeUser,
  requireAuth,
  checkUserDailyQuota
} = require('../services/auth');

router.post('/auth/register', (req, res) => {
  const { name = '', email = '', password = '', organization = '' } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(name).trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Please provide your full name (at least 2 characters).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const users = readCollection('users');
  if (users.some((u) => u.email === cleanEmail)) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const newUser = {
    id: crypto.randomUUID(),
    name: cleanName,
    email: cleanEmail,
    organization: String(organization || `${cleanName} Workspace`).trim().slice(0, 100),
    passwordHash: hashPassword(password),
    role: 'user',
    plan: 'starter',
    dailyLimit: Number(process.env.FREE_TIER_DAILY_LIMIT || 25),
    preferences: {
      tone: 'conversational',
      language: 'English',
      humanizePolish: true,
      preferredProvider: 'auto',
      roleDescription: ''
    },
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  writeCollection('users', users);

  appendAuditLog({
    actorId: newUser.id,
    actorEmail: newUser.email,
    action: 'auth.register',
    resource: 'users',
    ip: req.ip,
    details: { organization: newUser.organization }
  });

  const token = signToken({ sub: newUser.id, role: newUser.role });
  res.status(201).json({
    token,
    user: sanitizeUser(newUser),
    quota: checkUserDailyQuota(newUser)
  });
});

router.post('/auth/login', (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const users = readCollection('users');
  const user = users.find((u) => u.email === cleanEmail);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    appendAuditLog({
      actorId: 'anonymous',
      actorEmail: cleanEmail || null,
      action: 'auth.login_failed',
      resource: 'users',
      status: 'denied',
      ip: req.ip
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  appendAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.login',
    resource: 'users',
    ip: req.ip
  });

  const token = signToken({ sub: user.id, role: user.role });
  res.json({
    token,
    user: sanitizeUser(user),
    quota: checkUserDailyQuota(user)
  });
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    user: sanitizeUser(req.user),
    quota: checkUserDailyQuota(req.user)
  });
});

router.patch('/auth/preferences', requireAuth, (req, res) => {
  const { tone, language, humanizePolish, preferredProvider, roleDescription } = req.body || {};
  const users = readCollection('users');
  const idx = users.findIndex((u) => u.id === req.user.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'User account not found.' });
  }

  const prev = users[idx].preferences || {};
  users[idx].preferences = {
    tone: tone || prev.tone || 'conversational',
    language: language || prev.language || 'English',
    humanizePolish: typeof humanizePolish === 'boolean' ? humanizePolish : (prev.humanizePolish ?? true),
    preferredProvider: preferredProvider || prev.preferredProvider || 'auto',
    roleDescription: typeof roleDescription === 'string' ? roleDescription.slice(0, 300) : (prev.roleDescription || '')
  };

  writeCollection('users', users);
  res.json({
    user: sanitizeUser(users[idx])
  });
});

module.exports = router;
