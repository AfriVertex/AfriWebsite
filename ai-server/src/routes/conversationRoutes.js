/**
 * AfriVertex Conversation History & Account Data Sovereignty Routes
 */

'use strict';

const express = require('express');
const router = express.Router();

const { readCollection, writeCollection, appendAuditLog } = require('../services/storage');
const { requireAuth, sanitizeUser } = require('../services/auth');

router.get('/conversations', requireAuth, (req, res) => {
  const all = readCollection('conversations')
    .filter((c) => c.userId === req.user.id)
    .map((c) => ({
      id: c.id,
      title: c.title,
      messageCount: c.messages.length,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));

  res.json({ conversations: all });
});

router.get('/conversations/:id', requireAuth, (req, res) => {
  const convo = readCollection('conversations').find(
    (c) => c.id === req.params.id && c.userId === req.user.id
  );
  if (!convo) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  res.json({ conversation: convo });
});

router.delete('/conversations/:id', requireAuth, (req, res) => {
  const all = readCollection('conversations');
  const next = all.filter((c) => !(c.id === req.params.id && c.userId === req.user.id));
  if (next.length === all.length) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  writeCollection('conversations', next);
  res.json({ deleted: true });
});

router.get('/account/export', requireAuth, (req, res) => {
  const conversations = readCollection('conversations').filter((c) => c.userId === req.user.id);
  const docs = readCollection('knowledge_docs').filter((d) => d.ownerId === req.user.id);

  appendAuditLog({
    actorId: req.user.id,
    actorEmail: req.user.email,
    action: 'account.export',
    resource: 'users',
    ip: req.ip
  });

  res.json({
    exportedAt: new Date().toISOString(),
    account: sanitizeUser(req.user),
    conversations,
    knowledgeDocuments: docs
  });
});

module.exports = router;
