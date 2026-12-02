/**
 * AfriVertex Enterprise Governance & Admin Analytics Routes (Stage 2 & 4)
 */

'use strict';

const express = require('express');
const router = express.Router();

const { getPublicProvidersSummary } = require('../config/providers');
const { readCollection, writeCollection, appendAuditLog, isEncryptedAtRest } = require('../services/storage');
const { requireAdmin, sanitizeUser } = require('../services/auth');

router.get('/admin/overview', requireAdmin, (_req, res) => {
  const users = readCollection('users').map(sanitizeUser);
  const usage = readCollection('usage_logs');
  const audit = readCollection('audit_logs').slice(0, 40);
  const docs = readCollection('knowledge_docs');

  const providerBreakdown = {};
  let totalTokens = 0;

  for (const row of usage) {
    totalTokens += Number(row.estimatedTokens || 0);
    providerBreakdown[row.provider] = (providerBreakdown[row.provider] || 0) + 1;
  }

  res.json({
    security: {
      encryptionAtRest: isEncryptedAtRest(),
      apiKeysIsolatedOnServer: true
    },
    stats: {
      totalUsers: users.length,
      totalRequests: usage.length,
      estimatedTotalTokens: totalTokens,
      customKnowledgeDocs: docs.length
    },
    providers: getPublicProvidersSummary(),
    providerBreakdown,
    users,
    recentAuditLogs: audit
  });
});

router.patch('/admin/users/:id', requireAdmin, (req, res) => {
  const { plan, dailyLimit, role } = req.body || {};
  const users = readCollection('users');
  const idx = users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (plan && ['starter', 'pro', 'enterprise'].includes(plan)) {
    users[idx].plan = plan;
  }
  if (Number.isFinite(Number(dailyLimit)) && Number(dailyLimit) >= 1) {
    users[idx].dailyLimit = Number(dailyLimit);
  }
  if (role && ['user', 'admin'].includes(role)) {
    users[idx].role = role;
  }

  writeCollection('users', users);
  appendAuditLog({
    actorId: req.user.id,
    actorEmail: req.user.email,
    action: 'admin.user_update',
    resource: 'users',
    ip: req.ip,
    details: { targetUserId: req.params.id, plan: users[idx].plan, dailyLimit: users[idx].dailyLimit }
  });

  res.json({ user: sanitizeUser(users[idx]) });
});

module.exports = router;
