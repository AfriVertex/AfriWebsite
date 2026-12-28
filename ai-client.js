/**
 * AfriVertex Multi-AI Studio & Assistant Frontend Client
 * Security: Zero provider API keys exist in browser code. All LLM credentials and
 * private Business AI governance run strictly on AfriVertex's Express backend.
 * Live Internet Search works everywhere — both through the Node.js Express backend AND
 * directly across the open web when deployed on static hosting.
 */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    backendUrl: 'afv_ai_backend_url',
    token: 'afv_ai_auth_token',
    sessions: 'afv_ai_local_sessions',
    prefs: 'afv_ai_user_prefs'
  };

  const LANGUAGE_CODES = {
    English: 'en-US',
    French: 'fr-FR',
    Swahili: 'sw-KE',
    Arabic: 'ar-SA',
    Portuguese: 'pt-PT',
    Spanish: 'es-ES'
  };

  const ROUTE_DESCRIPTIONS = {
    auto: 'Auto-Route Active: Automatically chooses ChatGPT, Claude, DeepSeek, Gemini, Perplexity, or Open-Source + searches live internet sources in natural human tone.',
    council: 'Multi-AI Council Active: Concurrently cross-checks ChatGPT, Claude & DeepSeek (or open internet knowledge panels) and synthesizes agreements, differences & uncertainties.',
    openai: 'ChatGPT (OpenAI) Selected: General intelligence, balanced reasoning, vision, and image generation — grounded with live web search.',
    anthropic: 'Claude (Anthropic) Selected: Deep document synthesis, nuanced writing, contracts, and business strategy — grounded with live web search.',
    deepseek: 'DeepSeek Selected: High-precision software development, algorithms, SQL, and technical troubleshooting — backed by web & StackOverflow search.',
    gemini: 'Google Gemini Selected: Multimodal image/data reasoning, analytics, and large-context research — grounded with live web search.',
    perplexity: 'Perplexity Selected: Real-time internet research across global web indexes, news, academic works & citations.',
    opensource: 'Open-Source Engine Selected: Privacy-first & cost-optimized execution via OpenRouter / Groq / self-hosted Ollama.'
  };

  const BRAND_INTENT_REGEX = /\b(afrivertex|afriattend|geomining|premier global trust|lealie|sinkor|231776712230|231881996484|afrivertexsolutions|your company|your services|your partners|your headquarters|this website)\b/i;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
  }

  function stripHtmlToMarkdown(html) {
    let text = String(html || '');
    text = text.replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, code) => {
      return `\n\`\`\`\n${decodeHtmlEntities(code).trim()}\n\`\`\`\n`;
    });
    text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, code) => `\`${decodeHtmlEntities(code)}\``);
    text = text.replace(/<\/(p|div|li|h\d|br)>/gi, '\n');
    text = text.replace(/<[^>]+>/g, '');
    return decodeHtmlEntities(text).replace(/\n{3,}/g, '\n\n').trim();
  }

  function cleanRoboticPhrasingClient(text) {
    if (!text) return '';
    const segments = String(text).split(/(```[\s\S]*?```)/g);
    const openers = [
      /^(certainly|sure|of course|absolutely|definitely|great question|excellent question)[!,.\s]+(i('d| would) be (happy|glad|delighted) to (help|assist|explain|answer)[^.\n]*[.\n]+)?/i,
      /^(hello!?\s*)?(i'?m |as )an ai( language model)?[,.\s]+/i
    ];
    return segments.map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      let clean = seg.trim();
      if (idx === 0) {
        for (const rx of openers) {
          clean = clean.replace(rx, '').trim();
        }
      }
      return clean
        .replace(/\bIn today's fast-paced (digital |technological )?(world|landscape|era),?\s*/gi, '')
        .replace(/\bIt is worth noting that\s+/gi, 'Notably, ');
    }).join('\n').trim();
  }

  function formatInlineMarkdown(escapedLine) {
    return escapedLine
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  /** Safe XSS-escaped Markdown renderer supporting fenced code blocks, lists, and headings. */
  function renderMarkdownSafe(markdownText) {
    const raw = String(markdownText || '');
    const segments = raw.split(/(```[\s\S]*?```)/g);

    return segments.map((segment, idx) => {
      if (idx % 2 === 1) {
        const inner = segment.slice(3, -3);
        const firstNewline = inner.indexOf('\n');
        const lang = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : 'code';
        const codeBody = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;
        return `
          <div class="ai-code-block">
            <div class="ai-code-header">
              <span>${escapeHtml(lang || 'code')}</span>
              <button type="button" class="ai-code-copy-btn">Copy</button>
            </div>
            <pre><code>${escapeHtml(codeBody)}</code></pre>
          </div>
        `;
      }

      const lines = segment.split(/\r?\n/);
      const htmlParts = [];
      let inList = false;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          if (inList) {
            htmlParts.push('</ul>');
            inList = false;
          }
          continue;
        }

        if (trimmed.startsWith('### ')) {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<h4>${formatInlineMarkdown(escapeHtml(trimmed.slice(4)))}</h4>`);
        } else if (trimmed.startsWith('## ')) {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<h3>${formatInlineMarkdown(escapeHtml(trimmed.slice(3)))}</h3>`);
        } else if (/^[-*]\s+/.test(trimmed)) {
          if (!inList) {
            htmlParts.push('<ul>');
            inList = true;
          }
          htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(trimmed.replace(/^[-*]\s+/, '')))}</li>`);
        } else {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<p>${formatInlineMarkdown(escapeHtml(trimmed))}</p>`);
        }
      }

      if (inList) htmlParts.push('</ul>');
      return htmlParts.join('');
    }).join('');
  }

  /**
   * Browser-Side Multi-Source Live Internet Search Engine
   * Uses verified CORS-enabled public search APIs so even static hosting (Hostinger / localhost)
   * searches across the real internet rather than replying with hardcoded website bio text.
   */
  const BROWSER_STOP_WORDS = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'about',
    'what', 'who', 'where', 'when', 'why', 'how', 'which', 'can', 'could',
    'would', 'should', 'do', 'does', 'did', 'me', 'my', 'you', 'your', 'us',
    'today', 'now', 'current', 'latest', 'recent', 'please', 'tell', 'explain',
    'give', 'find', 'search', 'internet', 'web', 'clearly', 'simply', 'best'
  ]);

  const BrowserWebSearchEngine = {
    extractTopicTokens(text) {
      return [...new Set(
        String(text || '')
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !BROWSER_STOP_WORDS.has(w))
      )];
    },

    optimizeQuery(prompt) {
      let clean = String(prompt || '')
        .trim()
        .replace(/^(hi|hello|hey|please|can you|could you|would you|tell me about|tell me|explain to me|explain|give me|show me)\b[:,\s]*/i, '')
        .replace(/^(what is the|what is a|what are the|what are|who is the|who is|who was|where is the|where is|when was|when did|how does|how do i|how can i|search the (?:web|internet) for|look up)\b[:,\s]*/i, '')
        .replace(/[?!]+$/g, '')
        .replace(/\b(clearly|simply|in detail|step by step)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (clean.length < 3) clean = String(prompt || '').replace(/[?!]+$/g, '').trim();
      return clean.slice(0, 200);
    },

    computeRelevanceBoost(item, queryTokens, { newsIntent = false } = {}) {
      const titleLower = String(item.title || '').toLowerCase();
      const snippetLower = String(item.snippet || '').toLowerCase();
      const basePriority = Number(item.priority || 5);
      if (!queryTokens.length) return basePriority;

      let titleMatches = 0;
      let snippetMatches = 0;
      for (const tok of queryTokens) {
        if (titleLower.includes(tok)) titleMatches++;
        else if (snippetLower.includes(tok)) snippetMatches++;
      }

      const coverageRatio = (titleMatches + snippetMatches) / queryTokens.length;

      // Filter off-topic encyclopedia false positives (e.g. movies/unrelated country history)
      if (item.source === 'Wikipedia Encyclopedia' && queryTokens.length >= 2) {
        if (coverageRatio < 0.45 && titleMatches === 0) return -1;
        if (queryTokens.length >= 3 && titleMatches <= 1 && snippetMatches === 0) return -1;
      }
      if (newsIntent && /Hacker News|2026 in/i.test(`${item.source} ${item.title}`)) {
        return basePriority + 1.8 + titleMatches * 0.9;
      }
      return basePriority + titleMatches * 1.15 + snippetMatches * 0.5 + coverageRatio * 1.5;
    },

    evaluateMath(prompt) {
      const expr = String(prompt || '')
        .replace(/^(calculate|what is|compute|evaluate|solve)\s+/i, '')
        .replace(/\?+$/, '')
        .trim();
      if (!/^[0-9+\-*/().%\s^]+$/.test(expr) || !/[0-9]/.test(expr) || !/[+\-*/%^]/.test(expr)) {
        return null;
      }
      try {
        const safe = expr.replace(/\^/g, '**');
        const val = new Function(`"use strict"; return (${safe});`)();
        return (typeof val === 'number' && Number.isFinite(val)) ? { expr, val } : null;
      } catch {
        return null;
      }
    },

    async fetchJson(url, timeoutMs = 6500) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },

    reconstructAbstract(inv) {
      if (!inv || typeof inv !== 'object') return '';
      const words = [];
      for (const [word, positions] of Object.entries(inv)) {
        if (Array.isArray(positions)) {
          for (const p of positions) words[p] = word;
        }
      }
      return words.filter(Boolean).join(' ').slice(0, 520);
    },

    async searchWikipedia(query, { newsIntent = false } = {}) {
      const wikiQuery = newsIntent ? `2026 ${query}` : query;
      const data = await this.fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(wikiQuery)}&gsrlimit=5&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=9&format=json&origin=*`
      );
      const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
      return pages
        .filter((p) => p.extract && p.extract.trim().length > 25)
        .map((p, idx) => ({
          source: 'Wikipedia Encyclopedia',
          title: p.title,
          snippet: p.extract.trim(),
          url: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/\s+/g, '_'))}`,
          priority: 8.8 - idx * 0.45
        }));
    },

    async searchWikibooks(query) {
      const runSearch = async (q) => {
        const data = await this.fetchJson(
          `https://en.wikibooks.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=7&format=json&origin=*`
        );
        const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
        return pages
          .filter((p) => p.extract && p.extract.trim().length > 40)
          .map((p, idx) => ({
            source: 'Wikibooks How-To Guide',
            title: p.title,
            snippet: p.extract.trim().slice(0, 620),
            url: p.fullurl || `https://en.wikibooks.org/wiki/${encodeURIComponent(p.title.replace(/\s+/g, '_'))}`,
            priority: 9.5 - idx * 0.4
          }));
      };
      const stripped = String(query || '').replace(/\b(how to|how do i|how can i|steps to|in\s+[A-Z][a-z]+)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
      const primaryQuery = stripped.length >= 4 ? stripped : query;
      let results = await runSearch(primaryQuery);
      if (results.length === 0 && primaryQuery !== query) {
        results = await runSearch(query);
      }
      return results;
    },

    async searchDuckDuckGo(query) {
      const data = await this.fetchJson(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`
      );
      if (!data) return [];
      const items = [];
      if (data.Answer) {
        items.push({
          source: 'DuckDuckGo Instant Answer',
          title: data.Heading || query,
          snippet: String(data.Answer),
          url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
          priority: 10
        });
      }
      if (data.AbstractText) {
        items.push({
          source: `DuckDuckGo (${data.AbstractSource || 'Web'})`,
          title: data.Heading || query,
          snippet: data.AbstractText,
          url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
          priority: 8.7
        });
      }
      for (const t of (data.RelatedTopics || []).slice(0, 3)) {
        if (t.Text && t.FirstURL) {
          items.push({
            source: 'DuckDuckGo Web Topic',
            title: t.Text.split(' - ')[0].slice(0, 85),
            snippet: t.Text,
            url: t.FirstURL,
            priority: 6.5
          });
        }
      }
      return items;
    },

    async searchStackExchangeSite(query, site = 'stackoverflow') {
      const focused = this.extractTopicTokens(query).filter((w) => !['write', 'create', 'make', 'example'].includes(w)).slice(0, 6).join(' ') || query;
      const fetchQs = async (extraFilter) => {
        const data = await this.fetchJson(
          `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=${encodeURIComponent(site)}&q=${encodeURIComponent(focused)}&pagesize=3&filter=withbody${extraFilter}`
        );
        return data?.items || [];
      };
      let questions = await fetchQs('&accepted=True');
      if (!questions.length) questions = await fetchQs('');
      if (!questions.length) return [];

      const bestQ = questions.find((q) => q.is_answered && q.accepted_answer_id)
        || questions.find((q) => q.is_answered)
        || questions[0];

      let topAns = '';
      if (bestQ && bestQ.question_id) {
        const ansData = await this.fetchJson(
          `https://api.stackexchange.com/2.3/questions/${bestQ.question_id}/answers?order=desc&sort=votes&site=${encodeURIComponent(site)}&filter=withbody&pagesize=1`
        );
        const body = ansData?.items?.[0]?.body || '';
        topAns = stripHtmlToMarkdown(body).slice(0, 1400);
      }

      const siteLabels = {
        stackoverflow: 'StackOverflow Developer Q&A',
        superuser: 'SuperUser Tech Q&A',
        money: 'Finance & Business Q&A',
        workplace: 'Workplace & Career Q&A'
      };

      return questions.map((q) => ({
        source: siteLabels[site] || `StackExchange (${site})`,
        title: decodeHtmlEntities(q.title),
        snippet: bestQ && q.question_id === bestQ.question_id && topAns
          ? `Top Community Answer (Score ${q.score}):\n${topAns}`
          : stripHtmlToMarkdown(q.body || '').slice(0, 450),
        url: q.link,
        priority: bestQ && q.question_id === bestQ.question_id ? 9.4 : 8.1
      }));
    },

    async searchGitHub(query) {
      const data = await this.fetchJson(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=3`
      );
      return (data?.items || []).map((repo, idx) => ({
        source: `GitHub (${repo.stargazers_count?.toLocaleString() || 0} stars)`,
        title: repo.full_name,
        snippet: `${repo.description || 'Open-source repository'} (Language: ${repo.language || 'Multi'}).`,
        url: repo.html_url,
        priority: 7.4 - idx * 0.3
      }));
    },

    async searchDevTo(query) {
      const tagToken = (this.extractTopicTokens(query)[0] || '').replace(/[^a-z0-9]/g, '');
      if (!tagToken) return [];
      const data = await this.fetchJson(`https://dev.to/api/articles?tag=${encodeURIComponent(tagToken)}&per_page=3`);
      if (!Array.isArray(data)) return [];
      return data.map((art, idx) => ({
        source: 'Dev.to Engineering Web',
        title: art.title,
        snippet: `${art.description || ''} Published ${art.readable_publish_date || 'recently'}.`,
        url: art.url,
        priority: 7.8 - idx * 0.3
      }));
    },

    async searchOpenAlex(query) {
      const data = await this.fetchJson(
        `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=3`
      );
      return (data?.results || []).map((work, idx) => {
        const abstract = this.reconstructAbstract(work.abstract_inverted_index);
        const journal = work.primary_location?.source?.display_name || 'Scholarly Publication';
        return {
          source: `Research (${journal}${work.publication_year ? `, ${work.publication_year}` : ''})`,
          title: work.title,
          snippet: abstract || `Academic paper in ${journal} (${work.publication_year || 'Recent'}). Citations: ${work.cited_by_count || 0}.`,
          url: work.doi || work.id,
          priority: 7.8 - idx * 0.3
        };
      });
    },

    async searchHackerNews(query, { recentFirst = false } = {}) {
      const endpoint = recentFirst ? 'search_by_date' : 'search';
      const data = await this.fetchJson(
        `https://hn.algolia.com/api/v1/${endpoint}?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=4`
      );
      return (data?.hits || [])
        .filter((h) => h.title && (h.url || h.objectID))
        .map((h, idx) => ({
          source: 'Hacker News Live Web',
          title: h.title,
          snippet: h.story_text
            ? stripHtmlToMarkdown(h.story_text).slice(0, 420)
            : `Live article (${h.created_at ? h.created_at.slice(0, 10) : 'recent'}) · ${h.points || 0} points.`,
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          priority: (recentFirst ? 8.2 : 7.0) - idx * 0.3
        }));
    },

    async searchDictionary(prompt) {
      const m = String(prompt || '').match(/^(?:define|meaning of|what does)\s+([a-zA-Z-]{2,32})(?:\s+mean)?\??$/i);
      if (!m) return [];
      const data = await this.fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(m[1])}`);
      const first = Array.isArray(data) ? data[0] : null;
      if (!first) return [];
      const defs = (first.meanings || []).slice(0, 2).map((x) => `(${x.partOfSpeech}) ${x.definitions?.[0]?.definition || ''}`).filter(Boolean).join(' ');
      return [{
        source: 'English Dictionary',
        title: `Definition of "${first.word}"`,
        snippet: defs,
        url: first.sourceUrls?.[0] || `https://en.wiktionary.org/wiki/${encodeURIComponent(first.word)}`,
        priority: 9.6
      }];
    },

    async search(prompt, { capability = 'auto', provider = 'auto' } = {}) {
      const math = this.evaluateMath(prompt);
      if (math) {
        return {
          query: math.expr,
          directAnswer: `${math.expr} = **${math.val}**`,
          results: [{ source: 'Exact Calculation', title: math.expr, snippet: String(math.val), url: '' }],
          citations: []
        };
      }

      const q = this.optimizeQuery(prompt);
      if (!q) return { query: '', results: [], citations: [] };

      const lowerPrompt = String(prompt || '').toLowerCase();
      const isCoding = provider === 'deepseek' || capability === 'coding' ||
        /\b(code|javascript|typescript|python|react|next|node|express|html|css|sql|api|bug|debug|error|git|docker|linux|php|java|c\+\+|reverse a string|function)\b/i.test(lowerPrompt);

      const isTechSupport = capability === 'troubleshooting' ||
        /\b(wifi|windows|mac|ubuntu|server|nginx|apache|ssl|dns|cpanel|port|firewall|crash|slow computer)\b/i.test(lowerPrompt);

      const isBusinessFinance = capability === 'business' ||
        /\b(business|startup|company|tax|vat|invest|finance|profit|revenue|accounting|loan|bank|marketing|entrepreneur)\b/i.test(lowerPrompt);

      const isHowTo = /\b(how to|how do|how can|steps to|guide|tutorial|start a|learn)\b/i.test(lowerPrompt);
      const isRecentNews = /\b(latest|current|today|yesterday|this week|2026|2027|news|recent|headline|update|election|president|price)\b/i.test(lowerPrompt)
        && !/\b20(0\d|1\d|2[0-4])\b/.test(lowerPrompt);
      const isAcademicQuery = /\b(study|research paper|journal|peer-reviewed|meta-analysis|doi|cite|academic)\b/i.test(lowerPrompt);

      const tasks = [
        this.searchDuckDuckGo(q),
        this.searchWikipedia(q, { newsIntent: isRecentNews && /\bnews|latest|today\b/i.test(lowerPrompt) }),
        this.searchDictionary(prompt)
      ];

      if (isHowTo || isBusinessFinance) {
        tasks.push(this.searchWikibooks(q), this.searchStackExchangeSite(q, 'money'));
      }
      if (isCoding) {
        tasks.push(this.searchStackExchangeSite(q, 'stackoverflow'), this.searchGitHub(q), this.searchDevTo(q));
      } else if (isTechSupport) {
        tasks.push(this.searchStackExchangeSite(q, 'superuser'));
      }
      if ((isAcademicQuery || provider === 'council') && !isRecentNews) {
        tasks.push(this.searchOpenAlex(q), this.searchHackerNews(q, { recentFirst: isRecentNews }));
      } else {
        tasks.push(this.searchHackerNews(q, { recentFirst: isRecentNews }));
      }

      const settled = await Promise.allSettled(tasks);
      const queryTokens = this.extractTopicTokens(q);
      const raw = [];
      for (const s of settled) {
        if (s.status === 'fulfilled' && Array.isArray(s.value)) {
          for (const item of s.value) {
            const score = this.computeRelevanceBoost(item, queryTokens, { newsIntent: isRecentNews });
            if (score > 0) {
              raw.push({ ...item, _score: score });
            }
          }
        }
      }

      const seen = new Set();
      const deduped = [];
      for (const item of raw.sort((a, b) => b._score - a._score)) {
        const key = (item.url || item.title || '').toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
      }

      const results = deduped.slice(0, 7);
      const citations = results.filter((r) => r.url).map((r) => ({
        title: `${r.title} (${r.source})`,
        url: r.url,
        source: r.source
      }));

      return { query: q, results, citations };
    }
  };

  class AfriVertexAIClient {
    constructor() {
      this.apiBase = '';
      this.backendConnected = false;
      this.token = this.loadStorage(STORAGE_KEYS.token, '');
      this.user = null;
      this.providers = [];
      this.assistants = [];
      this.sessions = this.loadJson(STORAGE_KEYS.sessions, []);
      this.prefs = this.loadJson(STORAGE_KEYS.prefs, {
        tone: 'conversational',
        language: 'English',
        humanizePolish: true,
        roleDescription: ''
      });

      this.state = {
        provider: 'auto',
        capability: 'auto',
        assistantId: 'afrivertex-concierge',
        imageGenMode: false,
        privacyMode: false,
        useWebSearch: true,
        attachment: null,
        documentText: '',
        documentName: '',
        activeSessionId: null,
        messages: [],
        busy: false,
        floatProvider: 'auto'
      };

      this.recognition = null;
      this.isRecording = false;
      this.activeSpeech = null;

      this.init();
    }

    loadStorage(key, fallback) {
      try {
        return localStorage.getItem(key) || fallback;
      } catch {
        return fallback;
      }
    }

    saveStorage(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {}
    }

    loadJson(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    }

    saveJson(key, obj) {
      try {
        localStorage.setItem(key, JSON.stringify(obj));
      } catch {}
    }

    async init() {
      this.cacheElements();
      if (!this.elements.workbench) return;

      this.applyStoredPrefsToUI();
      this.bindEvents();
      this.renderHistoryList();
      await this.discoverAndCheckBackend();
    }

    cacheElements() {
      this.elements = {
        workbench: document.getElementById('aiWorkbench'),
        sidebar: document.getElementById('aiSidebar'),
        sidebarToggle: document.getElementById('aiSidebarToggle'),
        statusPill: document.getElementById('aiServerStatusPill'),
        statusText: document.getElementById('aiServerStatusText'),
        enginePills: document.querySelectorAll('#aiEnginePills .ai-engine-pill'),
        capButtons: document.querySelectorAll('#aiCapabilityList .ai-cap-btn'),
        assistantSelect: document.getElementById('aiAssistantSelect'),
        openModalBtn: document.getElementById('aiOpenPlatformModalBtn'),
        routeBanner: document.getElementById('aiRouteBanner'),
        messagesStream: document.getElementById('aiChatMessages'),
        welcomeState: document.getElementById('aiWelcomeState'),
        newChatBtn: document.getElementById('aiNewChatBtn'),
        exportChatBtn: document.getElementById('aiExportChatBtn'),
        historyList: document.getElementById('aiHistoryList'),
        attachmentPreview: document.getElementById('aiAttachmentPreview'),
        composerForm: document.getElementById('aiComposerForm'),
        promptInput: document.getElementById('aiPromptInput'),
        sendBtn: document.getElementById('aiSendBtn'),
        docInput: document.getElementById('aiDocUploadInput'),
        imageInput: document.getElementById('aiImageUploadInput'),
        attachDocBtn: document.getElementById('aiAttachDocBtn'),
        attachImageBtn: document.getElementById('aiAttachImageBtn'),
        genImageModeBtn: document.getElementById('aiGenImageModeBtn'),
        voiceBtn: document.getElementById('aiVoiceInputBtn'),
        voiceLabel: document.getElementById('aiVoiceLabel'),
        toneSelect: document.getElementById('aiToneSelect'),
        languageSelect: document.getElementById('aiLanguageSelect'),
        webSearchCheckbox: document.getElementById('aiWebSearchCheckbox'),
        privacyCheckbox: document.getElementById('aiPrivacyCheckbox'),

        // Platform Governance Modal
        platformModal: document.getElementById('aiPlatformModal'),
        closePlatformModal: document.getElementById('aiClosePlatformModal'),
        modalTabs: document.querySelectorAll('#aiPlatformModal .ai-modal-tab'),
        tabPanels: document.querySelectorAll('#aiPlatformModal .ai-tab-panel'),
        knowledgeForm: document.getElementById('aiKnowledgeUploadForm'),
        knowFileBtn: document.getElementById('aiKnowLoadFileBtn'),
        knowFileInput: document.getElementById('aiKnowFileInput'),
        knowTitle: document.getElementById('aiKnowTitle'),
        knowCollection: document.getElementById('aiKnowCollection'),
        knowContent: document.getElementById('aiKnowContent'),
        knowDocsList: document.getElementById('aiKnowledgeDocsList'),
        assistantForm: document.getElementById('aiCreateAssistantForm'),
        settingsForm: document.getElementById('aiSettingsForm'),
        backendUrlInput: document.getElementById('aiBackendUrlInput'),
        userRoleInput: document.getElementById('aiUserRoleInput'),
        humanizePolishCheckbox: document.getElementById('aiHumanizePolishCheckbox'),
        providersMatrix: document.getElementById('aiProvidersMatrix'),
        loginForm: document.getElementById('aiLoginForm'),
        registerForm: document.getElementById('aiRegisterForm'),
        authFormsWrap: document.getElementById('aiAuthFormsWrap'),
        profileDashboard: document.getElementById('aiProfileDashboard'),
        profileUserName: document.getElementById('aiProfileUserName'),
        profileUserMeta: document.getElementById('aiProfileUserMeta'),
        adminOverviewPanel: document.getElementById('aiAdminOverviewPanel'),
        logoutBtn: document.getElementById('aiLogoutBtn'),
        exportAccountBtn: document.getElementById('aiExportAccountBtn'),

        // Floating Widget
        floatToggle: document.getElementById('aiFloatingToggle'),
        floatDrawer: document.getElementById('aiFloatingDrawer'),
        floatClose: document.getElementById('aiFloatingClose'),
        floatExpandLink: document.getElementById('aiFloatExpandLink'),
        floatModeBtns: document.querySelectorAll('.ai-float-mode-btn'),
        floatMessages: document.getElementById('aiFloatingMessages'),
        floatForm: document.getElementById('aiFloatingForm'),
        floatInput: document.getElementById('aiFloatingInput')
      };
    }

    applyStoredPrefsToUI() {
      if (this.elements.toneSelect) this.elements.toneSelect.value = this.prefs.tone || 'conversational';
      if (this.elements.languageSelect) this.elements.languageSelect.value = this.prefs.language || 'English';
      if (this.elements.humanizePolishCheckbox) {
        this.elements.humanizePolishCheckbox.checked = this.prefs.humanizePolish !== false;
      }
      if (this.elements.userRoleInput) {
        this.elements.userRoleInput.value = this.prefs.roleDescription || '';
      }
    }

    async discoverAndCheckBackend() {
      const savedUrl = this.loadStorage(STORAGE_KEYS.backendUrl, '').replace(/\/+$/, '');
      const configUrl = (window.AFRIVERTEX_AI_CONFIG?.apiBaseUrl || '').replace(/\/+$/, '');
      const globalUrl = (window.AFRIVERTEX_AI_API_URL || '').replace(/\/+$/, '');
      const candidates = [];

      if (savedUrl) candidates.push(savedUrl);
      if (configUrl) candidates.push(configUrl);
      if (globalUrl) candidates.push(globalUrl);
      if (window.location.protocol !== 'file:') {
        candidates.push(`${window.location.origin}/api`);
      }
      if (['localhost', '127.0.0.1', ''].includes(window.location.hostname)) {
        candidates.push('http://localhost:3050/api');
      }

      const uniqueCandidates = [...new Set(candidates)];
      for (const candidate of uniqueCandidates) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          const res = await fetch(`${candidate}/health`, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              this.apiBase = candidate;
              this.backendConnected = true;
              if (this.elements.backendUrlInput) {
                this.elements.backendUrlInput.value = candidate;
              }
              this.updateStatusBadge(data);
              await Promise.all([
                this.refreshProviders(),
                this.refreshAssistants(),
                this.refreshKnowledgeDocs(),
                this.token ? this.refreshCurrentUser() : Promise.resolve()
              ]);
              return;
            }
          }
        } catch {
          // Try next endpoint cleanly
        }
      }

      this.backendConnected = false;
      if (this.elements.statusPill && this.elements.statusText) {
        this.elements.statusPill.classList.add('is-preview');
        this.elements.statusText.textContent = 'Live Internet Search Active';
      }
      this.renderOfflineProvidersInfo();
    }

    updateStatusBadge(health) {
      if (!this.elements.statusPill || !this.elements.statusText) return;
      const liveCount = Number(health.configuredProviders || 0);
      if (liveCount > 0) {
        this.elements.statusPill.classList.remove('is-preview');
        this.elements.statusText.textContent = `Server Live (${liveCount}/6 LLM + Web Search)`;
      } else {
        this.elements.statusPill.classList.add('is-preview');
        this.elements.statusText.textContent = 'Server Live (Web Search Active · Add LLM Keys)';
      }
    }

    async apiFetch(endpoint, options = {}) {
      if (!this.apiBase) {
        throw new Error('Express AI Server is not connected yet.');
      }
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      if (this.token) {
        headers.Authorization = `Bearer ${this.token}`;
      }

      const res = await fetch(`${this.apiBase}${endpoint}`, {
        ...options,
        headers
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    }

    bindEvents() {
      // Sidebar mobile toggle
      this.elements.sidebarToggle?.addEventListener('click', () => {
        const open = this.elements.sidebar.classList.toggle('is-open');
        this.elements.sidebarToggle.setAttribute('aria-expanded', String(open));
      });

      // Engine selector pills
      this.elements.enginePills.forEach((btn) => {
        btn.addEventListener('click', () => {
          const provider = btn.getAttribute('data-provider');
          this.setProvider(provider);
        });
      });

      // Capability sidebar buttons
      this.elements.capButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.elements.capButtons.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.state.capability = btn.getAttribute('data-capability') || 'auto';
          if (window.innerWidth <= 992) {
            this.elements.sidebar.classList.remove('is-open');
          }
        });
      });

      // Starter prompt cards
      this.workbenchBindStarters();

      // Assistant select
      this.elements.assistantSelect?.addEventListener('change', () => {
        this.state.assistantId = this.elements.assistantSelect.value;
      });

      // Web search toggle
      this.elements.webSearchCheckbox?.addEventListener('change', () => {
        this.state.useWebSearch = this.elements.webSearchCheckbox.checked;
      });

      // Privacy toggle
      this.elements.privacyCheckbox?.addEventListener('change', () => {
        this.state.privacyMode = this.elements.privacyCheckbox.checked;
        if (this.state.privacyMode) {
          this.elements.routeBanner.innerHTML = '<strong>Privacy Route Enabled:</strong> Prioritizes open-source / self-hosted execution when available.';
        } else {
          this.setProvider(this.state.provider);
        }
      });

      // Tone & Language changes update preferences
      this.elements.toneSelect?.addEventListener('change', () => {
        this.prefs.tone = this.elements.toneSelect.value;
        this.saveJson(STORAGE_KEYS.prefs, this.prefs);
      });
      this.elements.languageSelect?.addEventListener('change', () => {
        this.prefs.language = this.elements.languageSelect.value;
        this.saveJson(STORAGE_KEYS.prefs, this.prefs);
      });

      // File attachments
      this.elements.attachDocBtn?.addEventListener('click', () => this.elements.docInput?.click());
      this.elements.docInput?.addEventListener('change', (e) => this.handleDocumentUpload(e));

      this.elements.attachImageBtn?.addEventListener('click', () => this.elements.imageInput?.click());
      this.elements.imageInput?.addEventListener('change', (e) => this.handleImageUpload(e));

      // Generate Image mode toggle
      this.elements.genImageModeBtn?.addEventListener('click', () => {
        this.state.imageGenMode = !this.state.imageGenMode;
        this.elements.genImageModeBtn.classList.toggle('active-mode', this.state.imageGenMode);
        this.elements.promptInput.placeholder = this.state.imageGenMode
          ? 'Describe the image or visual concept you want AfriVertex AI to generate...'
          : 'Ask anything — code, business strategy, live research, document review, or launch Multi-AI Council...';
      });

      // Voice dictation
      this.elements.voiceBtn?.addEventListener('click', () => this.toggleVoiceInput());

      // New conversation & export
      this.elements.newChatBtn?.addEventListener('click', () => this.startNewSession());
      this.elements.exportChatBtn?.addEventListener('click', () => this.exportCurrentSession());

      // Composer submit & Enter shortcut
      this.elements.composerForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.submitMainPrompt();
      });

      this.elements.promptInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.submitMainPrompt();
        }
      });

      // Platform modal open/close & tabs
      this.elements.openModalBtn?.addEventListener('click', () => this.openPlatformModal('tabKnowledge'));
      this.elements.statusPill?.addEventListener('click', () => this.openPlatformModal('tabSettings'));
      this.elements.closePlatformModal?.addEventListener('click', () => this.closePlatformModal());

      this.elements.modalTabs.forEach((tab) => {
        tab.addEventListener('click', () => this.switchModalTab(tab.getAttribute('data-tab')));
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.elements.platformModal?.classList.contains('is-open')) {
          this.closePlatformModal();
        }
      });

      // Knowledge Center forms
      this.elements.knowFileBtn?.addEventListener('click', () => this.elements.knowFileInput?.click());
      this.elements.knowFileInput?.addEventListener('change', (e) => this.loadKnowledgeTextFile(e));
      this.elements.knowledgeForm?.addEventListener('submit', (e) => this.handleSaveKnowledge(e));

      // Business AI Builder
      this.elements.assistantForm?.addEventListener('submit', (e) => this.handleCreateAssistant(e));

      // Backend & Preferences Settings
      this.elements.settingsForm?.addEventListener('submit', (e) => this.handleSaveSettings(e));

      // Account & Auth
      this.elements.loginForm?.addEventListener('submit', (e) => this.handleLogin(e));
      this.elements.registerForm?.addEventListener('submit', (e) => this.handleRegister(e));
      this.elements.logoutBtn?.addEventListener('click', () => this.handleLogout());
      this.elements.exportAccountBtn?.addEventListener('click', () => this.handleExportAccount());

      // Floating Assistant Dock
      this.elements.floatToggle?.addEventListener('click', () => {
        const isOpen = this.elements.floatDrawer.classList.toggle('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', String(!isOpen));
        this.elements.floatToggle.setAttribute('aria-expanded', String(isOpen));
      });

      this.elements.floatClose?.addEventListener('click', () => {
        this.elements.floatDrawer.classList.remove('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', 'true');
        this.elements.floatToggle.setAttribute('aria-expanded', 'false');
      });

      this.elements.floatExpandLink?.addEventListener('click', () => {
        this.elements.floatDrawer.classList.remove('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', 'true');
      });

      this.elements.floatModeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.elements.floatModeBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.state.floatProvider = btn.getAttribute('data-float-provider') || 'auto';
        });
      });

      this.elements.floatForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.submitFloatingPrompt();
      });
    }

    workbenchBindStarters() {
      document.querySelectorAll('.ai-starter-card').forEach((card) => {
        card.addEventListener('click', () => {
          const prompt = card.getAttribute('data-prompt') || '';
          const provider = card.getAttribute('data-provider') || 'auto';
          this.setProvider(provider);
          this.elements.promptInput.value = prompt;
          this.submitMainPrompt();
        });
      });
    }

    setProvider(providerId) {
      this.state.provider = providerId;
      this.elements.enginePills.forEach((p) => {
        const match = p.getAttribute('data-provider') === providerId;
        p.classList.toggle('active', match);
        p.setAttribute('aria-selected', String(match));
      });
      if (this.elements.routeBanner) {
        const text = ROUTE_DESCRIPTIONS[providerId] || ROUTE_DESCRIPTIONS.auto;
        this.elements.routeBanner.textContent = text;
      }
    }

    handleDocumentUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 1024 * 1024) {
        this.appendSystemNotice('Please select a text document under 1 MB for browser parsing.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this.state.documentText = String(reader.result || '');
        this.state.documentName = file.name;
        this.state.attachment = null;
        this.renderAttachmentPreview();
      };
      reader.readAsText(file);
      event.target.value = '';
    }

    handleImageUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        this.appendSystemNotice('Please choose an image under 5 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this.state.attachment = {
          type: 'image',
          name: file.name,
          dataUrl: String(reader.result || '')
        };
        this.state.documentText = '';
        this.state.documentName = '';
        this.renderAttachmentPreview();
      };
      reader.readAsDataURL(file);
      event.target.value = '';
    }

    renderAttachmentPreview() {
      const box = this.elements.attachmentPreview;
      if (!box) return;

      if (!this.state.documentText && !this.state.attachment) {
        box.classList.remove('is-visible');
        box.innerHTML = '';
        return;
      }

      box.classList.add('is-visible');
      if (this.state.attachment) {
        box.innerHTML = `
          <div>
            <img src="${escapeHtml(this.state.attachment.dataUrl)}" alt="Attached preview" class="ai-attachment-thumb">
            <span>Attached image: <strong>${escapeHtml(this.state.attachment.name)}</strong></span>
          </div>
          <button type="button" class="ai-msg-action-btn" id="aiClearAttachBtn">Remove</button>
        `;
      } else {
        const words = this.state.documentText.trim().split(/\s+/).length;
        box.innerHTML = `
          <span>Attached document: <strong>${escapeHtml(this.state.documentName)}</strong> (${words} words ready for analysis)</span>
          <button type="button" class="ai-msg-action-btn" id="aiClearAttachBtn">Remove</button>
        `;
      }

      document.getElementById('aiClearAttachBtn')?.addEventListener('click', () => {
        this.state.attachment = null;
        this.state.documentText = '';
        this.state.documentName = '';
        this.renderAttachmentPreview();
      });
    }

    toggleVoiceInput() {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        this.appendSystemNotice('Voice dictation requires a browser with Web Speech API support (Chrome, Edge, or Safari).');
        return;
      }

      if (this.isRecording && this.recognition) {
        this.recognition.stop();
        return;
      }

      this.recognition = new SpeechRec();
      const lang = this.elements.languageSelect?.value || 'English';
      this.recognition.lang = LANGUAGE_CODES[lang] || 'en-US';
      this.recognition.interimResults = true;
      this.recognition.continuous = false;

      this.isRecording = true;
      this.elements.voiceBtn.classList.add('is-recording');
      this.elements.voiceLabel.textContent = 'Listening...';

      this.recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        this.elements.promptInput.value = transcript;
      };

      this.recognition.onend = () => {
        this.isRecording = false;
        this.elements.voiceBtn.classList.remove('is-recording');
        this.elements.voiceLabel.textContent = 'Voice';
      };

      this.recognition.onerror = () => {
        this.isRecording = false;
        this.elements.voiceBtn.classList.remove('is-recording');
        this.elements.voiceLabel.textContent = 'Voice';
      };

      this.recognition.start();
    }

    speakText(text) {
      if (!('speechSynthesis' in window)) {
        this.appendSystemNotice('Text-to-speech is not supported in this browser.');
        return;
      }
      window.speechSynthesis.cancel();
      const clean = String(text || '').replace(/```[\s\S]*?```/g, ' Code snippet omitted. ').replace(/[*#`]/g, '');
      const utterance = new SpeechSynthesisUtterance(clean);
      const lang = this.elements.languageSelect?.value || 'English';
      utterance.lang = LANGUAGE_CODES[lang] || 'en-US';
      window.speechSynthesis.speak(utterance);
    }

    async submitMainPrompt() {
      const prompt = this.elements.promptInput.value.trim();
      if (!prompt && !this.state.documentText && !this.state.attachment) return;
      if (this.state.busy) return;

      if (this.elements.welcomeState) {
        this.elements.welcomeState.style.display = 'none';
      }

      this.state.busy = true;
      this.elements.sendBtn.disabled = true;

      const userLabel = prompt || `Analyze attached file: ${this.state.documentName || this.state.attachment?.name}`;
      this.appendMessageCard({ role: 'user', content: userLabel });
      this.state.messages.push({ role: 'user', content: userLabel });

      this.elements.promptInput.value = '';
      const docSnapshot = this.state.documentText;
      const docNameSnapshot = this.state.documentName;
      const attachSnapshot = this.state.attachment;
      this.state.documentText = '';
      this.state.documentName = '';
      this.state.attachment = null;
      this.renderAttachmentPreview();

      const loadingEl = this.appendLoadingCard(
        this.state.imageGenMode
          ? 'Generating visual concept...'
          : this.state.provider === 'council'
            ? 'Searching internet & convening Multi-AI Council...'
            : 'Searching live internet & synthesizing answer...'
      );

      try {
        let assistantRecord;

        if (this.state.imageGenMode) {
          this.state.imageGenMode = false;
          this.elements.genImageModeBtn.classList.remove('active-mode');
          this.elements.promptInput.placeholder = 'Ask anything — code, business strategy, live research, document review, or launch Multi-AI Council...';

          const imgData = this.backendConnected
            ? await this.apiFetch('/image/generate', {
                method: 'POST',
                body: JSON.stringify({ prompt })
              })
            : this.generateOfflineImageFallback(prompt);

          assistantRecord = {
            role: 'assistant',
            providerName: 'AfriVertex Image Studio',
            model: imgData.modelUsed,
            simulated: Boolean(imgData.simulated),
            content: imgData.note || `Visual generated for prompt: "${prompt}"`,
            imageUrl: imgData.imageUrl
          };
        } else if (!this.backendConnected) {
          assistantRecord = await this.runDirectInternetSearchAndSynthesize(
            prompt,
            docSnapshot,
            docNameSnapshot,
            {
              provider: this.state.provider,
              capability: this.state.capability,
              useWebSearch: this.state.useWebSearch
            }
          );
        } else if (this.state.provider === 'council') {
          const data = await this.apiFetch('/council', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              messages: this.state.messages.slice(-8, -1),
              capability: this.state.capability,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English',
              humanizePolish: this.prefs.humanizePolish !== false,
              useWebSearch: this.state.useWebSearch,
              assistantId: this.state.assistantId,
              documentText: docSnapshot,
              documentName: docNameSnapshot,
              attachment: attachSnapshot,
              conversationId: this.state.activeSessionId
            })
          });

          assistantRecord = {
            role: 'assistant',
            providerName: 'Multi-AI Council (ChatGPT + Claude + DeepSeek)',
            model: data.synthesis?.judge,
            simulated: Boolean(data.simulated),
            latencyMs: data.latencyMs,
            content: data.synthesis?.finalAnswer || '',
            council: {
              panelResponses: data.panelResponses,
              synthesis: data.synthesis
            },
            citations: [
              ...(data.webSources || []),
              ...(data.knowledgeSources || []).map((k) => ({ title: `${k.title} (${k.collection})`, url: '#ai-studio' }))
            ]
          };
          if (data.conversationId) this.state.activeSessionId = data.conversationId;
        } else {
          const data = await this.apiFetch('/chat', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              messages: this.state.messages.slice(-10, -1),
              provider: this.state.provider,
              capability: this.state.capability,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English',
              humanizePolish: this.prefs.humanizePolish !== false,
              privacyMode: this.state.privacyMode,
              useWebSearch: this.state.useWebSearch,
              assistantId: this.state.assistantId,
              documentText: docSnapshot,
              documentName: docNameSnapshot,
              attachment: attachSnapshot,
              conversationId: this.state.activeSessionId
            })
          });

          const routeTag = data.selectionMode === 'auto'
            ? `Auto -> ${data.providerName}`
            : data.providerName;

          assistantRecord = {
            role: 'assistant',
            providerName: routeTag,
            model: data.model,
            routingReason: data.routingReason,
            simulated: Boolean(data.simulated),
            latencyMs: data.latencyMs,
            content: data.answer,
            citations: [
              ...(data.citations || []),
              ...(data.knowledgeSources || []).map((k) => ({ title: `Knowledge Center: ${k.title}`, url: '#ai-studio' }))
            ]
          };
          if (data.conversationId) this.state.activeSessionId = data.conversationId;
        }

        loadingEl.remove();
        this.appendMessageCard(assistantRecord);
        this.state.messages.push(assistantRecord);
        this.saveCurrentLocalSession(userLabel);
      } catch (err) {
        loadingEl.remove();
        this.appendSystemNotice(`AI Request Error: ${err.message}`);
      } finally {
        this.state.busy = false;
        this.elements.sendBtn.disabled = false;
      }
    }

    async submitFloatingPrompt() {
      const prompt = this.elements.floatInput?.value.trim();
      if (!prompt) return;

      this.appendFloatMessage(prompt, true);
      this.elements.floatInput.value = '';

      const thinking = this.appendFloatMessage('Searching & thinking...', false);

      try {
        let answerText = '';
        if (!this.backendConnected) {
          const direct = await this.runDirectInternetSearchAndSynthesize(prompt, '', '', {
            provider: this.state.floatProvider,
            capability: 'auto',
            useWebSearch: true
          });
          answerText = direct.content;
        } else if (this.state.floatProvider === 'council') {
          const data = await this.apiFetch('/council', {
            method: 'POST',
            body: JSON.stringify({ prompt, tone: this.prefs.tone || 'conversational', useWebSearch: true })
          });
          answerText = `[Council Consensus]\n${data.synthesis?.finalAnswer || ''}`;
        } else {
          const data = await this.apiFetch('/chat', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              provider: this.state.floatProvider,
              tone: this.prefs.tone || 'conversational',
              useWebSearch: true
            })
          });
          answerText = `[${data.providerName}] ${data.answer}`;
        }
        thinking.innerHTML = renderMarkdownSafe(answerText);
      } catch (err) {
        thinking.textContent = `Search error: ${err.message}`;
      }
    }

    appendFloatMessage(text, isUser) {
      const div = document.createElement('div');
      div.className = `ai-float-msg ${isUser ? 'is-user' : ''}`;
      if (isUser) {
        div.textContent = text;
      } else {
        div.innerHTML = renderMarkdownSafe(text);
      }
      this.elements.floatMessages.appendChild(div);
      this.elements.floatMessages.scrollTop = this.elements.floatMessages.scrollHeight;
      return div;
    }

    appendLoadingCard(message) {
      const card = document.createElement('div');
      card.className = 'ai-msg-card ai-msg-assistant';
      card.textContent = message;
      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
      return card;
    }

    appendSystemNotice(text) {
      const card = document.createElement('div');
      card.className = 'ai-msg-card ai-msg-assistant';
      card.innerHTML = `<span class="ai-msg-preview-pill">SYSTEM NOTICE</span><div>${escapeHtml(text)}</div>`;
      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
    }

    appendMessageCard(msg) {
      const card = document.createElement('article');
      card.className = `ai-msg-card ${msg.role === 'user' ? 'ai-msg-user' : 'ai-msg-assistant'}`;

      if (msg.role === 'user') {
        card.textContent = msg.content;
        this.elements.messagesStream.appendChild(card);
        this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
        return;
      }

      const meta = document.createElement('div');
      meta.className = 'ai-msg-meta';
      const statusBadge = msg.simulated
        ? '<span class="ai-msg-preview-pill">LIVE WEB SEARCH</span>'
        : '<span class="ai-msg-engine-badge">LIVE AI ENGINE</span>';
      meta.innerHTML = `
        <span class="ai-msg-engine-badge">${escapeHtml(msg.providerName || 'AfriVertex AI')} ${msg.model ? `· ${escapeHtml(msg.model)}` : ''}</span>
        <div>${statusBadge} ${msg.latencyMs ? `· ${msg.latencyMs}ms` : ''}</div>
      `;
      card.appendChild(meta);

      const contentDiv = document.createElement('div');
      contentDiv.className = 'ai-msg-content';
      contentDiv.innerHTML = renderMarkdownSafe(msg.content);
      card.appendChild(contentDiv);

      if (msg.imageUrl) {
        const imgWrap = document.createElement('div');
        imgWrap.className = 'ai-generated-image-wrap';
        imgWrap.innerHTML = `<img src="${escapeHtml(msg.imageUrl)}" alt="Generated visual" class="ai-generated-image">`;
        card.appendChild(imgWrap);
      }

      // Render deduplicated clickable citation links
      if (Array.isArray(msg.citations) && msg.citations.length > 0) {
        const cites = document.createElement('div');
        cites.className = 'ai-citations-bar';
        const seenCite = new Set();

        msg.citations.forEach((cite) => {
          const isObj = cite && typeof cite === 'object';
          const title = isObj ? (cite.title || cite.url) : String(cite || '');
          const url = isObj ? cite.url : (/^https?:\/\//i.test(title) ? title : '');
          const dedupeKey = `${title}|${url}`.toLowerCase();
          if (!title || seenCite.has(dedupeKey)) return;
          seenCite.add(dedupeKey);

          if (url && /^https?:\/\//i.test(url)) {
            const link = document.createElement('a');
            link.className = 'ai-citation-chip';
            link.href = url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = title.length > 58 ? `${title.slice(0, 58)}... ↗` : `${title} ↗`;
            cites.appendChild(link);
          } else {
            const chip = document.createElement('span');
            chip.className = 'ai-citation-chip';
            chip.textContent = title;
            cites.appendChild(chip);
          }
        });

        if (cites.children.length > 0) {
          card.appendChild(cites);
        }
      }

      if (msg.council && msg.council.synthesis) {
        card.appendChild(this.buildCouncilComparisonElement(msg.council));
      }

      const actions = document.createElement('div');
      actions.className = 'ai-msg-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'ai-msg-action-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(msg.content || '');
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
      });

      const listenBtn = document.createElement('button');
      listenBtn.type = 'button';
      listenBtn.className = 'ai-msg-action-btn';
      listenBtn.textContent = 'Listen (Voice)';
      listenBtn.addEventListener('click', () => this.speakText(msg.content));

      const humanizeBtn = document.createElement('button');
      humanizeBtn.type = 'button';
      humanizeBtn.className = 'ai-msg-action-btn';
      humanizeBtn.textContent = 'Refine Human Tone';
      humanizeBtn.addEventListener('click', async () => {
        if (!this.backendConnected) {
          const polished = cleanRoboticPhrasingClient(msg.content);
          msg.content = polished;
          contentDiv.innerHTML = renderMarkdownSafe(polished);
          humanizeBtn.textContent = 'Tone Refined ✓';
          return;
        }
        humanizeBtn.textContent = 'Refining...';
        try {
          const res = await this.apiFetch('/humanize', {
            method: 'POST',
            body: JSON.stringify({
              text: msg.content,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English'
            })
          });
          msg.content = res.rewritten;
          contentDiv.innerHTML = renderMarkdownSafe(res.rewritten);
          humanizeBtn.textContent = 'Tone Refined ✓';
        } catch {
          humanizeBtn.textContent = 'Refine Human Tone';
        }
      });

      actions.append(copyBtn, listenBtn, humanizeBtn);
      card.appendChild(actions);

      card.querySelectorAll('.ai-code-copy-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const codeEl = btn.closest('.ai-code-block')?.querySelector('code');
          if (codeEl) {
            navigator.clipboard?.writeText(codeEl.textContent || '');
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
          }
        });
      });

      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
    }

    buildCouncilComparisonElement({ panelResponses = [], synthesis }) {
      const box = document.createElement('div');
      box.className = 'ai-council-box';

      const buildListSection = (title, items) => {
        if (!Array.isArray(items) || items.length === 0) return '';
        return `
          <div class="ai-council-section-title">${escapeHtml(title)}</div>
          <ul class="ai-council-list">
            ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        `;
      };

      const panelsHtml = panelResponses.map((p) => `
        <div class="ai-council-member-card">
          <strong>${escapeHtml(p.name)} (${escapeHtml(p.model || p.provider)})</strong>
          <div>${renderMarkdownSafe(p.answer || p.error || 'No response')}</div>
        </div>
      `).join('');

      box.innerHTML = `
        ${buildListSection('Agreements Across Sources', synthesis.agreements)}
        ${buildListSection('Differences & Trade-offs', synthesis.disagreements)}
        ${buildListSection('Verification Notes', synthesis.uncertainties)}
        <details class="ai-council-details">
          <summary>Compare Individual Engine Perspectives (${panelResponses.length})</summary>
          <div class="ai-council-panels-grid">${panelsHtml}</div>
        </details>
      `;

      return box;
    }

    saveCurrentLocalSession(firstPrompt) {
      if (!this.state.activeSessionId) {
        this.state.activeSessionId = `local-${Date.now().toString(36)}`;
      }
      const existingIdx = this.sessions.findIndex((s) => s.id === this.state.activeSessionId);
      const record = {
        id: this.state.activeSessionId,
        title: String(firstPrompt || 'AI Session').slice(0, 48),
        updatedAt: new Date().toISOString(),
        messages: this.state.messages.slice(-40)
      };
      if (existingIdx !== -1) {
        this.sessions[existingIdx] = record;
      } else {
        this.sessions.unshift(record);
      }
      if (this.sessions.length > 25) this.sessions.length = 25;
      this.saveJson(STORAGE_KEYS.sessions, this.sessions);
      this.renderHistoryList();
    }

    renderHistoryList() {
      const list = this.elements.historyList;
      if (!list) return;
      if (this.sessions.length === 0) {
        list.innerHTML = '<p class="ai-history-empty">Conversations appear here as you chat.</p>';
        return;
      }

      list.innerHTML = '';
      this.sessions.forEach((sess) => {
        const row = document.createElement('div');
        row.className = `ai-history-item ${sess.id === this.state.activeSessionId ? 'active' : ''}`;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'ai-history-title';
        titleSpan.textContent = sess.title;
        titleSpan.addEventListener('click', () => this.loadLocalSession(sess.id));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ai-history-del';
        delBtn.textContent = '×';
        delBtn.title = 'Delete session';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.sessions = this.sessions.filter((s) => s.id !== sess.id);
          this.saveJson(STORAGE_KEYS.sessions, this.sessions);
          if (this.state.activeSessionId === sess.id) {
            this.startNewSession();
          } else {
            this.renderHistoryList();
          }
        });

        row.append(titleSpan, delBtn);
        list.appendChild(row);
      });
    }

    loadLocalSession(sessionId) {
      const sess = this.sessions.find((s) => s.id === sessionId);
      if (!sess) return;
      this.state.activeSessionId = sess.id;
      this.state.messages = [...sess.messages];
      this.elements.messagesStream.innerHTML = '';
      sess.messages.forEach((m) => this.appendMessageCard(m));
      this.renderHistoryList();
    }

    startNewSession() {
      this.state.activeSessionId = null;
      this.state.messages = [];
      this.elements.messagesStream.innerHTML = '';
      if (this.elements.welcomeState) {
        this.elements.messagesStream.appendChild(this.elements.welcomeState);
        this.elements.welcomeState.style.display = 'block';
      }
      this.renderHistoryList();
    }

    exportCurrentSession() {
      if (this.state.messages.length === 0) {
        this.appendSystemNotice('Start a conversation first before exporting.');
        return;
      }
      const lines = [
        '# AfriVertex AI Transcript',
        `Exported: ${new Date().toISOString()}`,
        '',
        ...this.state.messages.map((m) => `## ${m.role === 'user' ? 'User' : (m.providerName || 'AfriVertex AI')}\n\n${m.content}\n`)
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `afrivertex-ai-transcript-${Date.now()}.md`;
      a.click();
      URL.revokeObjectURL(url);
    }

    /**
     * Direct Browser Internet Search & Synthesis (runs when Express backend is not linked yet).
     * Never restricts general world questions to AfriVertex website content!
     */
    async runDirectInternetSearchAndSynthesize(prompt, docText = '', docName = '', { provider = 'auto', capability = 'auto', useWebSearch = true } = {}) {
      const started = performance.now();

      if (docText) {
        const words = docText.trim().split(/\s+/).length;
        const snippet = docText.trim().slice(0, 420).replace(/\s+/g, ' ');
        return {
          role: 'assistant',
          providerName: 'Document Analyzer (Browser)',
          model: 'Local Document Parser',
          simulated: true,
          latencyMs: Math.round(performance.now() - started),
          content: `Analyzed **${docName}** (${words} words).\n\n**Opening Excerpt:**\n${snippet}${docText.length > 420 ? '...' : ''}\n\n*Connect your Node.js backend (\`ai-server\`) with Claude or ChatGPT API keys under **Knowledge & Account -> Humanization & Backend** for deep multi-page AI summarization.*`
        };
      }

      const sections = [];
      const citations = [];

      // Only pull AfriVertex website records if explicitly asking about AfriVertex or its Liberia partners
      if (BRAND_INTENT_REGEX.test(prompt)) {
        const q = prompt.toLowerCase();
        if (/partner|geomining|premier|lealie/.test(q)) {
          sections.push('AfriVertex Solutions partners with **GEOMINING & ENVIRONMENTAL CONSULTANCY INC** (Sinkor, Monrovia), **Premier Global Trust Group of Companies** (6th Street, Sinkor, Monrovia), and **Lealie Group of Companies** (Ashmun & Lynch Streets, Monrovia).');
        } else {
          sections.push('AfriVertex Solutions is headquartered in **Monrovia, Liberia**, engineering Enterprise Web Platforms, Mobile Apps (Flutter / iOS / Android), Branding & UI Systems, Data & AI pipelines, Cloud Infrastructure, and 24/7 SRE Support (<4hr SLA, `info@afrivertex.tech` / `+231 776 712230`).');
        }
      }

      let webData = { query: prompt, results: [], citations: [] };
      if (useWebSearch) {
        webData = await BrowserWebSearchEngine.search(prompt, { capability, provider });
      }

      if (webData.directAnswer) {
        sections.push(webData.directAnswer);
      } else if (webData.results && webData.results.length > 0) {
        const lead = webData.results[0];
        const extras = webData.results.slice(1, 5);
        sections.push(`**${lead.title}**\n\n${lead.snippet}`);

        if (extras.length > 0) {
          const supportingLines = extras.map((item) => {
            const clean = String(item.snippet || '').replace(/\s+/g, ' ').trim();
            const shortTxt = clean.length > 420 ? `${clean.slice(0, 420)}...` : clean;
            return `- **${item.title}** (*${item.source}*): ${shortTxt}`;
          });
          sections.push(`### Additional Internet Sources\n${supportingLines.join('\n')}`);
        }
        citations.push(...webData.citations);
      } else if (sections.length === 0) {
        sections.push(`I searched open internet sources for **"${prompt}"** but found no direct structured extract. Try rephrasing with clearer keywords, or connect your Express AI Server (\`ai-server\`) with your OpenAI, Claude, DeepSeek, Gemini, or Perplexity keys for full generative reasoning.`);
      }

      const latencyMs = Math.round(performance.now() - started);

      // Build Council view if Multi-AI Council was chosen in browser mode
      if (provider === 'council') {
        const rList = webData.results || [];
        const encyclopediaPick = rList.find((r) => r.source.includes('Wikipedia') || r.source.includes('DuckDuckGo'));
        const techPick = rList.find((r) => r.source.includes('StackOverflow') || r.source.includes('GitHub') || r.source.includes('Hacker News'));
        const researchPick = rList.find((r) => r.source.includes('Research') || r.source.includes('Dictionary')) || rList[1];

        const panelResponses = [
          {
            name: 'General Web & Encyclopedia View',
            model: encyclopediaPick?.source || 'Open Knowledge',
            answer: encyclopediaPick ? `**${encyclopediaPick.title}**\n\n${encyclopediaPick.snippet}` : 'No general encyclopedic match.'
          },
          {
            name: 'Technical & Developer View',
            model: techPick?.source || 'Developer Web',
            answer: techPick ? `**${techPick.title}**\n\n${techPick.snippet}` : 'No developer forum match for this query.'
          },
          {
            name: 'Research & Academic View',
            model: researchPick?.source || 'OpenAlex / Web',
            answer: researchPick ? `**${researchPick.title}**\n\n${researchPick.snippet}` : 'No extra academic match for this query.'
          }
        ];

        const synthesis = {
          judge: 'AfriVertex Live Internet Council',
          simulated: true,
          agreements: rList.length > 0
            ? [`Retrieved ${rList.length} verified internet sources across multiple open knowledge databases for "${webData.query}".`]
            : ['Waiting for Express AI Server connection for private LLM deliberation.'],
          disagreements: ['Each open-internet panel emphasizes a different angle (encyclopedic overview, developer code solutions, or peer-reviewed research).'],
          uncertainties: ['Connect `ai-server` with OPENAI_API_KEY, ANTHROPIC_API_KEY, and DEEPSEEK_API_KEY to enable live ChatGPT vs Claude vs DeepSeek cross-deliberation.'],
          finalAnswer: cleanRoboticPhrasingClient(sections.join('\n\n'))
        };

        return {
          role: 'assistant',
          providerName: 'Multi-AI Internet Council',
          model: 'Open Web Multi-Source',
          simulated: true,
          latencyMs,
          content: synthesis.finalAnswer,
          citations,
          council: { panelResponses, synthesis }
        };
      }

      const engineLabelMap = {
        auto: 'Auto-Route (Live Internet Search)',
        openai: 'ChatGPT · Web Grounded',
        anthropic: 'Claude · Web Grounded',
        deepseek: 'DeepSeek · Technical Web',
        gemini: 'Google Gemini · Web Research',
        perplexity: 'Perplexity · Internet Research',
        opensource: 'Open-Source · Web Grounded'
      };

      return {
        role: 'assistant',
        providerName: engineLabelMap[provider] || 'Live Internet Search',
        model: 'Open Web Search Engine',
        simulated: true,
        latencyMs,
        content: cleanRoboticPhrasingClient(sections.join('\n\n')),
        citations
      };
    }

    generateOfflineImageFallback(prompt) {
      const safe = String(prompt || 'AfriVertex Concept').replace(/[<>&"']/g, '').slice(0, 60);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="360"><rect width="700" height="360" fill="#071409"/><text x="36" y="80" fill="#4ade80" font-size="16" font-family="Arial">AFRIVERTEX IMAGE STUDIO · OFFLINE PREVIEW</text><text x="36" y="130" fill="#fff" font-size="22" font-family="Arial">${safe}</text></svg>`;
      return {
        simulated: true,
        modelUsed: 'offline-svg-preview',
        imageUrl: `data:image/svg+xml;base64,${btoa(svg)}`,
        note: 'Connect the Node.js AI server with OPENAI_API_KEY configured to generate full AI images.'
      };
    }

    /* ── Platform Modal, Knowledge Center, Business AI, Auth & Admin ── */
    openPlatformModal(tabId) {
      this.elements.platformModal?.classList.add('is-open');
      this.elements.platformModal?.setAttribute('aria-hidden', 'false');
      if (tabId) this.switchModalTab(tabId);
    }

    closePlatformModal() {
      this.elements.platformModal?.classList.remove('is-open');
      this.elements.platformModal?.setAttribute('aria-hidden', 'true');
    }

    switchModalTab(tabId) {
      this.elements.modalTabs.forEach((t) => {
        const active = t.getAttribute('data-tab') === tabId;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      this.elements.tabPanels.forEach((p) => {
        p.classList.toggle('active', p.id === tabId);
      });
    }

    async refreshProviders() {
      try {
        const data = await this.apiFetch('/providers');
        this.providers = data.providers || [];
        this.renderProvidersMatrix();
      } catch {}
    }

    renderProvidersMatrix() {
      if (!this.elements.providersMatrix) return;
      this.elements.providersMatrix.innerHTML = this.providers.map((p) => `
        <div class="ai-doc-row">
          <div>
            <strong>${escapeHtml(p.name)} (${escapeHtml(p.model)})</strong>
            <span>${escapeHtml(p.role)}</span>
          </div>
          <span class="search-result-badge">${p.configured ? 'LIVE KEY READY' : 'WEB FALLBACK / NEEDS KEY'}</span>
        </div>
      `).join('');
    }

    renderOfflineProvidersInfo() {
      if (!this.elements.providersMatrix) return;
      this.elements.providersMatrix.innerHTML = `
        <div class="ai-doc-row">
          <div>
            <strong>Browser Live Internet Search Active</strong>
            <span>Answering across DuckDuckGo, Wikipedia, StackOverflow, GitHub, OpenAlex, and Hacker News automatically. Link your Node.js ai-server URL above to also run your private ChatGPT, Claude, DeepSeek, Gemini &amp; Perplexity API keys.</span>
          </div>
        </div>
      `;
    }

    async refreshAssistants() {
      try {
        const data = await this.apiFetch('/assistants');
        this.assistants = data.assistants || [];
        if (this.elements.assistantSelect && this.assistants.length > 0) {
          const prev = this.state.assistantId;
          this.elements.assistantSelect.innerHTML = this.assistants
            .map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`)
            .join('');
          this.elements.assistantSelect.value = this.assistants.some((a) => a.id === prev) ? prev : this.assistants[0].id;
        }
      } catch {}
    }

    async refreshKnowledgeDocs() {
      if (!this.elements.knowDocsList || !this.backendConnected) return;
      try {
        const data = await this.apiFetch('/knowledge');
        const docs = data.docs || [];
        this.elements.knowDocsList.innerHTML = docs.map((d) => `
          <div class="ai-doc-row">
            <div>
              <strong>${escapeHtml(d.title)}</strong>
              <span>${escapeHtml(d.collection)} · ${d.chunkCount} chunks · ${d.sourceType === 'official' ? 'Official Built-in' : 'Uploaded'}</span>
            </div>
            ${d.sourceType !== 'official' ? `<button type="button" class="btn btn-secondary ai-del-doc-btn" data-doc-id="${escapeHtml(d.id)}">Remove</button>` : ''}
          </div>
        `).join('');

        this.elements.knowDocsList.querySelectorAll('.ai-del-doc-btn').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await this.apiFetch(`/knowledge/${btn.getAttribute('data-doc-id')}`, { method: 'DELETE' });
              await this.refreshKnowledgeDocs();
            } catch {}
          });
        });
      } catch {}
    }

    loadKnowledgeTextFile(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (!this.elements.knowTitle.value) {
          this.elements.knowTitle.value = file.name.replace(/\.[^.]+$/, '');
        }
        this.elements.knowContent.value = String(reader.result || '');
      };
      reader.readAsText(file);
      event.target.value = '';
    }

    async handleSaveKnowledge(e) {
      e.preventDefault();
      if (!this.backendConnected) {
        alert('Connect your Node.js AI Server first under the Humanization & Backend tab.');
        return;
      }
      try {
        await this.apiFetch('/knowledge', {
          method: 'POST',
          body: JSON.stringify({
            title: this.elements.knowTitle.value.trim(),
            collection: this.elements.knowCollection.value.trim() || 'Company Policies & Manuals',
            content: this.elements.knowContent.value.trim()
          })
        });
        this.elements.knowledgeForm.reset();
        this.elements.knowCollection.value = 'Company Policies & Manuals';
        await this.refreshKnowledgeDocs();
      } catch (err) {
        alert(err.message);
      }
    }

    async handleCreateAssistant(e) {
      e.preventDefault();
      if (!this.backendConnected) {
        alert('Connect your Node.js AI Server first under the Humanization & Backend tab.');
        return;
      }
      try {
        const res = await this.apiFetch('/assistants', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('aiBizName').value.trim(),
            collectionFilter: document.getElementById('aiBizCollection').value.trim() || 'all',
            preferredProvider: document.getElementById('aiBizProvider').value,
            defaultTone: document.getElementById('aiBizTone').value,
            systemInstructions: document.getElementById('aiBizInstructions').value.trim()
          })
        });
        this.elements.assistantForm.reset();
        await this.refreshAssistants();
        if (res.assistant?.id) {
          this.state.assistantId = res.assistant.id;
          this.elements.assistantSelect.value = res.assistant.id;
        }
        this.closePlatformModal();
      } catch (err) {
        alert(err.message);
      }
    }

    async handleSaveSettings(e) {
      e.preventDefault();
      const customUrl = this.elements.backendUrlInput.value.trim().replace(/\/+$/, '');
      this.saveStorage(STORAGE_KEYS.backendUrl, customUrl);

      this.prefs.roleDescription = this.elements.userRoleInput.value.trim();
      this.prefs.humanizePolish = this.elements.humanizePolishCheckbox.checked;
      this.saveJson(STORAGE_KEYS.prefs, this.prefs);

      await this.discoverAndCheckBackend();

      if (this.token && this.backendConnected) {
        try {
          await this.apiFetch('/auth/preferences', {
            method: 'PATCH',
            body: JSON.stringify({
              tone: this.prefs.tone,
              language: this.prefs.language,
              humanizePolish: this.prefs.humanizePolish,
              roleDescription: this.prefs.roleDescription
            })
          });
        } catch {}
      }
    }

    async handleLogin(e) {
      e.preventDefault();
      try {
        const res = await this.apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('aiLoginEmail').value.trim(),
            password: document.getElementById('aiLoginPassword').value
          })
        });
        this.setAuthenticatedSession(res.token, res.user, res.quota);
      } catch (err) {
        alert(err.message);
      }
    }

    async handleRegister(e) {
      e.preventDefault();
      try {
        const res = await this.apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('aiRegName').value.trim(),
            organization: document.getElementById('aiRegOrg').value.trim(),
            email: document.getElementById('aiRegEmail').value.trim(),
            password: document.getElementById('aiRegPassword').value
          })
        });
        this.setAuthenticatedSession(res.token, res.user, res.quota);
      } catch (err) {
        alert(err.message);
      }
    }

    async refreshCurrentUser() {
      try {
        const res = await this.apiFetch('/auth/me');
        this.setAuthenticatedSession(this.token, res.user, res.quota);
      } catch {
        this.handleLogout();
      }
    }

    setAuthenticatedSession(token, user, quota) {
      this.token = token;
      this.user = user;
      this.saveStorage(STORAGE_KEYS.token, token);

      this.elements.authFormsWrap?.classList.add('ai-hidden-block');
      this.elements.profileDashboard?.classList.remove('ai-hidden-block');

      if (this.elements.profileUserName) {
        this.elements.profileUserName.textContent = `${user.name} (${user.role.toUpperCase()})`;
      }
      if (this.elements.profileUserMeta) {
        const quotaTxt = quota ? `Daily Usage: ${quota.usedToday}/${quota.limit}` : '';
        this.elements.profileUserMeta.textContent = `${user.organization} · Plan: ${user.plan} · ${quotaTxt}`;
      }

      this.refreshKnowledgeDocs();
      this.refreshAssistants();
      if (user.role === 'admin') {
        this.loadAdminOverview();
      } else if (this.elements.adminOverviewPanel) {
        this.elements.adminOverviewPanel.innerHTML = '';
      }
    }

    async loadAdminOverview() {
      try {
        const data = await this.apiFetch('/admin/overview');
        this.elements.adminOverviewPanel.innerHTML = `
          <div class="ai-doc-row">
            <div>
              <strong>Admin Governance Overview</strong>
              <span>Users: ${data.stats.totalUsers} · Requests: ${data.stats.totalRequests} · Est. Tokens: ${data.stats.estimatedTotalTokens} · Encrypted At Rest: ${data.security.encryptionAtRest ? 'YES' : 'NO'}</span>
            </div>
          </div>
        `;
      } catch {}
    }

    async handleExportAccount() {
      try {
        const data = await this.apiFetch('/account/export');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `afrivertex-account-export-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        alert(err.message);
      }
    }

    handleLogout() {
      this.token = '';
      this.user = null;
      this.saveStorage(STORAGE_KEYS.token, '');
      this.elements.authFormsWrap?.classList.remove('ai-hidden-block');
      this.elements.profileDashboard?.classList.add('ai-hidden-block');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.AfriVertexAI = new AfriVertexAIClient();
  });
})();
