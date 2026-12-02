/**
 * AfriVertex Solutions — Multi-AI Orchestration Server (Node.js / Express)
 * Hosts all AI provider integrations privately on AfriVertex infrastructure.
 */

'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { bootstrapAdminUser, attachUserIfPresent } = require('./services/auth');
const aiRoutes = require('./routes/aiRoutes');
const knowledgeRoutes = require('./routes/knowledgeRoutes');
const authRoutes = require('./routes/authRoutes');
const conversationRoutes = require('./routes/conversationRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createRateLimiter() {
  const windowMs = 15 * 60 * 1000;
  const maxRequests = Number(process.env.RATE_LIMIT_MAX_PER_15MIN || 90);
  const buckets = new Map();

  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const record = buckets.get(key);

    if (!record || now > record.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests from this IP address. Please wait a few minutes and try again.'
      });
    }
    return next();
  };
}

function buildCorsOptions() {
  const rawOrigins = (process.env.CORS_ORIGIN || '').trim();
  if (!rawOrigins) {
    return { origin: true, credentials: true };
  }
  const allowList = rawOrigins.split(',').map((o) => o.trim()).filter(Boolean);
  return {
    origin(origin, callback) {
      // Allow server-to-server, curl, file previews, and explicit origins
      if (!origin || origin === 'null' || allowList.includes('*') || allowList.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin not permitted by CORS policy: ${origin}`));
    },
    credentials: true
  };
}

function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  }));
  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', createRateLimiter());
  app.use('/api', attachUserIfPresent);

  // Ensure initial admin exists if configured in .env
  bootstrapAdminUser();

  // Mount API Modules
  app.use('/api', aiRoutes);
  app.use('/api', knowledgeRoutes);
  app.use('/api', authRoutes);
  app.use('/api', conversationRoutes);
  app.use('/api', adminRoutes);

  // Optional static site serving for unified single-server / local deployments
  const serveStatic = process.env.SERVE_STATIC === 'true' || process.argv.includes('--serve-static');
  if (serveStatic) {
    const siteRoot = path.resolve(__dirname, '../..');
    app.use(express.static(siteRoot));
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'AfriVertex Multi-AI Orchestration API',
        healthEndpoint: '/api/health',
        providersEndpoint: '/api/providers'
      });
    });
  }

  // Centralized error handler (never leaks secrets or raw stack traces in production)
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    const message = err.message || 'An unexpected server error occurred.';
    if (status >= 500) {
      console.error('[AfriVertex AI Server Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const port = Number(process.env.PORT || 3050);
  app.listen(port, () => {
    console.log(`[AfriVertex AI Server] Running on http://localhost:${port}`);
  });
}

module.exports = { createApp, app };
