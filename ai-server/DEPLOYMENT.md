# AfriVertex Multi-AI Platform — Node.js / Express Setup & cPanel Deployment Guide

## 1. Architecture Ownership & Security Model
AfriVertex Solutions maintains 100% private ownership and operational control over:
- Website UI, branding, editorial voice rules, and client capabilities (`index.html`, `styles.css`, `ai-client.js`)
- Multi-AI routing, Multi-AI Council synthesis, Knowledge Center, and Business AI orchestration (`ai-server/`)
- All provider API credentials stored strictly inside `ai-server/.env` (never exposed to browser JS)
- Customer accounts, salted password hashes (PBKDF2-SHA256), conversation history, and audit trails

---

## 2. Quick Local Run (Full-Stack Website + AI Backend)

1. Navigate into `ai-server` and install dependencies:
   ```bash
   cd ai-server
   npm install
   ```
2. Copy `.env.example` to `.env` and insert any provider API keys you wish to activate:
   ```bash
   cp .env.example .env
   ```
   - `OPENAI_API_KEY` — ChatGPT (general reasoning, vision & image generation)
   - `ANTHROPIC_API_KEY` — Claude (long documents, writing & deep analysis)
   - `DEEPSEEK_API_KEY` — DeepSeek (programming & technical reasoning)
   - `GEMINI_API_KEY` — Google Gemini (multimodal research & structured data)
   - `PERPLEXITY_API_KEY` — Perplexity (live web search with URL citations)
   - `OPENSOURCE_API_KEY` / `OPENSOURCE_BASE_URL` — OpenRouter, Groq, Together, or local Ollama
3. Launch the backend (with `--serve-static` for full site preview on port `3050`):
   ```bash
   node src/server.js --serve-static
   ```
4. Open `http://localhost:3050` in your browser and scroll to **AfriVertex AI Studio** or click the floating **Ask AfriVertex AI** dock.

---

## 3. Deploying to cPanel Node.js Selector (or VPS) alongside Hostinger Static Site

### Option A: Subdomain AI Backend (`https://ai.afrivertexsolutions.tech`) + Hostinger Static Frontend
1. Upload the `ai-server/` folder to your cPanel hosting account (outside `public_html`, e.g., `/home/<user>/afrivertex-ai-server`).
2. In **cPanel -> Setup Node.js App**:
   - **Node.js version:** `20.x` or `22.x` (minimum `18.18+`)
   - **Application root:** `/home/<user>/afrivertex-ai-server`
   - **Application startup file:** `src/server.js`
   - **Application URL:** `ai.afrivertexsolutions.tech`
3. Click **Run NPM Install** inside cPanel.
4. Set your environment variables in `.env` or cPanel's Environment Variables panel (ensure `CORS_ORIGIN` includes `https://afrivertex.com,https://www.afrivertex.com,https://afrivertexsolutions.tech`).
5. On the static frontend (`index.html`), set `window.AFRIVERTEX_AI_API_URL = 'https://ai.afrivertexsolutions.tech/api';` before loading `ai-client.js` (or enter `https://ai.afrivertexsolutions.tech/api` once inside **AI Studio -> Settings / Backend Endpoint**).

### Option B: Unified Node.js Deployment on VPS (PM2 + Nginx)
1. Set `SERVE_STATIC=true` in `ai-server/.env`.
2. Start via PM2: `pm2 start src/server.js --name afrivertex-ai`.
3. Reverse-proxy HTTPS traffic from Nginx to `127.0.0.1:3050`.
