/**
 * AfriVertex Knowledge Center & Business AI Routes
 */

'use strict';

const express = require('express');
const router = express.Router();
const { appendAuditLog } = require('../services/storage');
const {
  listKnowledgeDocs,
  addKnowledgeDoc,
  deleteKnowledgeDoc,
  searchKnowledge,
  listAssistants,
  createAssistant
} = require('../services/knowledgeCenter');

function getWorkspace(req) {
  return req.user ? (req.user.organization || req.user.id) : 'public';
}

router.get('/knowledge', (req, res) => {
  const workspaceId = getWorkspace(req);
  const docs = listKnowledgeDocs({ workspaceId, includePublic: true }).map((d) => ({
    id: d.id,
    title: d.title,
    collection: d.collection,
    sourceType: d.sourceType,
    workspaceId: d.workspaceId,
    charCount: d.charCount || d.content.length,
    chunkCount: d.chunkCount || 1,
    createdAt: d.createdAt,
    preview: d.content.slice(0, 180)
  }));
  res.json({ docs });
});

router.post('/knowledge', (req, res, next) => {
  try {
    const { title, content, collection, sourceType } = req.body || {};
    const workspaceId = getWorkspace(req);

    const saved = addKnowledgeDoc({
      title,
      content,
      collection: collection || 'Company Policies & Manuals',
      sourceType: sourceType || 'upload',
      workspaceId,
      ownerId: req.user ? req.user.id : null
    });

    appendAuditLog({
      actorId: req.user ? req.user.id : 'guest',
      actorEmail: req.user ? req.user.email : null,
      action: 'knowledge.create',
      resource: 'knowledge_docs',
      ip: req.ip,
      details: { docId: saved.id, title: saved.title, collection: saved.collection }
    });

    res.status(201).json({ doc: saved });
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
});

router.delete('/knowledge/:id', (req, res, next) => {
  try {
    const deleted = deleteKnowledgeDoc(req.params.id, req.user);
    if (!deleted) {
      return res.status(404).json({ error: 'Knowledge document not found (built-in official records cannot be deleted).' });
    }
    appendAuditLog({
      actorId: req.user ? req.user.id : 'guest',
      actorEmail: req.user ? req.user.email : null,
      action: 'knowledge.delete',
      resource: 'knowledge_docs',
      ip: req.ip,
      details: { docId: req.params.id }
    });
    res.json({ deleted: true });
  } catch (err) {
    err.statusCode = 403;
    next(err);
  }
});

router.post('/knowledge/search', (req, res) => {
  const { query = '', collectionFilter = 'all', limit = 5 } = req.body || {};
  const results = searchKnowledge(query, {
    workspaceId: getWorkspace(req),
    collectionFilter,
    limit
  });
  res.json({ results });
});

router.get('/assistants', (req, res) => {
  const assistants = listAssistants({ workspaceId: getWorkspace(req) });
  res.json({ assistants });
});

router.post('/assistants', (req, res, next) => {
  try {
    const { name, description, collectionFilter, preferredProvider, defaultTone, systemInstructions } = req.body || {};
    const assistant = createAssistant({
      name,
      description,
      collectionFilter,
      preferredProvider,
      defaultTone,
      systemInstructions,
      workspaceId: getWorkspace(req),
      ownerId: req.user ? req.user.id : null
    });

    appendAuditLog({
      actorId: req.user ? req.user.id : 'guest',
      actorEmail: req.user ? req.user.email : null,
      action: 'assistant.create',
      resource: 'assistants',
      ip: req.ip,
      details: { assistantId: assistant.id, name: assistant.name }
    });

    res.status(201).json({ assistant });
  } catch (err) {
    err.statusCode = 400;
    next(err);
  }
});

module.exports = router;
