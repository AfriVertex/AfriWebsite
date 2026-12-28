# AfriVertex Multi-AI Platform — API Keys, Local Testing & Hostinger Deployment Guide

## 1. Security & Ownership Architecture
AfriVertex Solutions maintains full private control over:
- Website UI & browser live search ([index.html](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/index.html), [ai-config.js](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/ai-config.js), [ai-client.js](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/ai-client.js))
- Multi-AI routing, Multi-AI Council synthesis, Knowledge Center, Business AI & live internet web search (`ai-server/`)
- **API keys live ONLY in `ai-server/.env` (or your Node.js host Environment Variables)** and are ignored by `.gitignore`. Never place keys inside browser JS files.

---

## 2. Step-by-Step: Add Your API Keys Locally & Run Full Generative AI

1. Open [ai-server/.env](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/ai-server/.env) directly in VS Code **or** run the guided wizard inside `ai-server/`:
   ```bash
   cd ai-server
   npm install
   npm run setup
   ```
2. Paste whichever API keys you want active:
   - `OPENAI_API_KEY` — ChatGPT (`platform.openai.com/api-keys`)
   - `ANTHROPIC_API_KEY` — Claude (`console.anthropic.com`)
   - `DEEPSEEK_API_KEY` — DeepSeek (`platform.deepseek.com`)
   - `GEMINI_API_KEY` — Google Gemini (`aistudio.google.com/apikey` — free tier available)
   - `PERPLEXITY_API_KEY` — Perplexity (`perplexity.ai/settings/api`)
   - `OPENSOURCE_API_KEY` — OpenRouter (`openrouter.ai`) or Groq (`console.groq.com` — fast free tier available)
   - Optional Web Index boosters: `TAVILY_API_KEY`, `SERPER_API_KEY`, or `BRAVE_SEARCH_API_KEY` (even without these, `ai-server` searches Bing News RSS, Google News RSS, DuckDuckGo, Wikipedia, Wikibooks, StackExchange, OpenAlex, and Hacker News live).
3. Start the full unified local server:
   ```bash
   cd ai-server
   npm run start:web
   ```
4. Open `http://localhost:3050` in your browser. The AI Studio status pill will turn green showing `Server Live (<N>/6 LLM + Web Search)`.

---

## 3. Deploying Live to Hostinger (`https://afrivertex.com`)

Because standard Hostinger `public_html/` GitHub auto-deploy serves static files (HTML/CSS/JS) rather than long-running Node.js servers, connect your live Hostinger domain in one of these ways:

### Option A: Host `ai-server` on Hostinger Business / Cloud Node.js Web App or Hostinger VPS
1. Deploy the `ai-server/` folder on your Node.js 20+ server (`src/server.js` as startup file).
2. Add your API keys and `CORS_ORIGIN=https://afrivertex.com,https://www.afrivertex.com,https://afrivertexsolutions.tech` in your server's `.env` or Environment Variables panel.
3. Point a subdomain such as `https://ai.afrivertexsolutions.tech` (HTTPS) to port `3050` (or the assigned Node.js app URL).
4. Set `apiBaseUrl: 'https://ai.afrivertexsolutions.tech/api'` inside [ai-config.js](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/ai-config.js), commit, and push so `https://afrivertex.com` connects automatically for every visitor.

### Option B: Hostinger Static Site (`afrivertex.com`) + Render / Railway / cPanel Node.js for `ai-server`
1. Connect this GitHub repo to **Render** or **Railway** (or **cPanel -> Setup Node.js App**).
   - **Root Directory:** `ai-server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
2. Paste your API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`, `JWT_SECRET`, `CORS_ORIGIN`) in the hosting dashboard's **Environment Variables** section.
3. Paste your live Node.js URL + `/api` (e.g. `https://afrivertex-ai.onrender.com/api`) into [ai-config.js](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/ai-config.js) and push to `main` (or test immediately by pasting it into **AI Studio -> Knowledge & Account -> Humanization & Backend**).
