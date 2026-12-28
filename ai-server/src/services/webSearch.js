/**
 * AfriVertex Live Internet Search Engine
 * Searches across the open internet in real time using:
 *   - Optional whole-web search indexes (Tavily, Google/Serper, Brave Search) when configured in .env
 *   - Always-active open internet engines: Bing News RSS (with rich summaries + real URLs),
 *     Google News RSS, DuckDuckGo Instant Answer, Wikipedia Extracts, Wikibooks How-To Guides,
 *     Multi-Site StackExchange (StackOverflow, Money/Finance, Workplace, SuperUser, Biology, Physics),
 *     OpenAlex Scholarly Works, Hacker News Live Web, & English Dictionary API.
 */

'use strict';

const FETCH_TIMEOUT_MS = 8500;
const USER_AGENT = 'Mozilla/5.0 (compatible; AfriVertex-AI-Search/2.5; +https://afrivertex.com)';

const QUERY_STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'about',
  'what', 'who', 'where', 'when', 'why', 'how', 'which', 'can', 'could',
  'would', 'should', 'do', 'does', 'did', 'me', 'my', 'you', 'your', 'us',
  'today', 'now', 'current', 'latest', 'recent', 'please', 'tell', 'explain',
  'give', 'find', 'search', 'internet', 'web', 'clearly', 'simply', 'best'
]);

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {})
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

function stripHtmlPreserveCode(html) {
  let text = String(html || '');
  text = text.replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, code) => {
    return `\n\`\`\`\n${decodeHtmlEntities(code).trim()}\n\`\`\`\n`;
  });
  text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, code) => `\`${decodeHtmlEntities(code)}\``);
  text = text.replace(/<\/(p|div|li|h\d|br)>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(text).replace(/\n{3,}/g, '\n\n').trim();
}

function extractTopicTokens(text) {
  return [...new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !QUERY_STOP_WORDS.has(w))
  )];
}

function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (Array.isArray(positions)) {
      for (const pos of positions) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 650);
}

/** Converts conversational user prompts into clean search engine keywords. */
function optimizeSearchQuery(prompt) {
  const original = String(prompt || '').trim();
  if (!original) return '';

  let cleaned = original
    .replace(/^(hi|hello|hey|please|can you|could you|would you|tell me about|tell me|explain to me|explain|give me|show me)\b[:,\s]*/i, '')
    .replace(/^(what is the|what is a|what are the|what are|who is the|who is|who was|where is the|where is|when was|when did|how does|how do i|how can i|search the (?:web|internet) for|look up)\b[:,\s]*/i, '')
    .replace(/[?!]+$/g, '')
    .replace(/\b(clearly|simply|in detail|step by step)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length < 3) {
    cleaned = original.replace(/[?!]+$/g, '').trim();
  }
  return cleaned.slice(0, 220);
}

/** Evaluates safe pure mathematical expressions if the user asks a calculation. */
function evaluateSafeMath(prompt) {
  const exprMatch = String(prompt || '')
    .replace(/^(calculate|what is|compute|evaluate|solve)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();

  if (!/^[0-9+\-*/().%\s^]+$/.test(exprMatch) || !/[0-9]/.test(exprMatch) || !/[+\-*/%^]/.test(exprMatch)) {
    return null;
  }

  try {
    const normalized = exprMatch.replace(/\^/g, '**');
    const fn = new Function(`"use strict"; return (${normalized});`);
    const result = fn();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return { expression: exprMatch, result };
    }
  } catch {
    return null;
  }
  return null;
}

/** Computes how relevant a search item truly is to the core query tokens to block off-topic false matches. */
function computeRelevanceBoost(item, queryTokens, { newsIntent = false } = {}) {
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

  // Reject weak encyclopedia false positives (e.g. matching only a country name on a 3+ word question)
  if (item.source === 'Wikipedia Encyclopedia' && queryTokens.length >= 2) {
    if (coverageRatio < 0.45 && titleMatches === 0) return -1;
    if (queryTokens.length >= 3 && titleMatches <= 1 && snippetMatches === 0) return -1;
  }

  if (newsIntent && item.source.startsWith('Live News')) {
    let freshnessBoost = 0;
    if (item.publishedAt) {
      const ts = Date.parse(item.publishedAt);
      if (Number.isFinite(ts)) {
        const ageDays = Math.max(0, (Date.now() - ts) / 86400000);
        if (ageDays <= 14) freshnessBoost = 2.2;
        else if (ageDays <= 45) freshnessBoost = 1.2;
      }
    }
    return basePriority + 2.8 + freshnessBoost + titleMatches * 0.8 + snippetMatches * 0.3;
  }

  return basePriority + titleMatches * 1.15 + snippetMatches * 0.5 + coverageRatio * 1.5;
}

async function searchTavily(query) {
  const apiKey = (process.env.TAVILY_API_KEY || '').trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'advanced',
        include_answer: true,
        max_results: 5
      })
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = [];
    if (data.answer) {
      items.push({
        source: 'Tavily Web Synthesis',
        title: `Live Web Answer: ${query}`,
        snippet: data.answer,
        url: data.results?.[0]?.url || 'https://tavily.com',
        priority: 12
      });
    }
    for (const r of data.results || []) {
      items.push({
        source: 'Live Web (Tavily)',
        title: r.title,
        snippet: String(r.content || '').slice(0, 700),
        url: r.url,
        priority: 10
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchSerper(query) {
  const apiKey = (process.env.SERPER_API_KEY || '').trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey
      },
      body: JSON.stringify({ q: query, num: 6 })
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = [];
    if (data.answerBox?.answer || data.answerBox?.snippet) {
      items.push({
        source: 'Google Answer Box',
        title: data.answerBox.title || query,
        snippet: data.answerBox.answer || data.answerBox.snippet,
        url: data.answerBox.link || 'https://google.com',
        priority: 12
      });
    }
    if (data.knowledgeGraph?.description) {
      items.push({
        source: 'Google Knowledge Graph',
        title: data.knowledgeGraph.title || query,
        snippet: data.knowledgeGraph.description,
        url: data.knowledgeGraph.website || 'https://google.com',
        priority: 10.5
      });
    }
    for (const r of (data.organic || []).slice(0, 5)) {
      items.push({
        source: 'Google Search',
        title: r.title,
        snippet: r.snippet,
        url: r.link,
        priority: 9.8
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchBrave(query) {
  const apiKey = (process.env.BRAVE_SEARCH_API_KEY || '').trim();
  if (!apiKey) return [];
  try {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`;
    const res = await fetchWithTimeout(url, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey
      }
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.web?.results || []).map((r) => ({
      source: 'Brave Web Search',
      title: r.title,
      snippet: r.description,
      url: r.url,
      priority: 9.8
    }));
  } catch {
    return [];
  }
}

async function searchDuckDuckGo(query) {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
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
        priority: 8.6
      });
    }
    if (Array.isArray(data.RelatedTopics)) {
      for (const topic of data.RelatedTopics.slice(0, 3)) {
        if (topic.Text && topic.FirstURL) {
          items.push({
            source: 'DuckDuckGo Web Topic',
            title: topic.Text.split(' - ')[0].slice(0, 90),
            snippet: topic.Text,
            url: topic.FirstURL,
            priority: 6.5
          });
        }
      }
    }
    return items;
  } catch {
    return [];
  }
}

function extractBingTargetUrl(rawUrl) {
  const decoded = decodeHtmlEntities(rawUrl);
  const urlMatch = decoded.match(/[?&]url=([^&]+)/i);
  if (urlMatch && urlMatch[1]) {
    try {
      return decodeURIComponent(urlMatch[1]);
    } catch {
      return decoded;
    }
  }
  return decoded;
}

async function searchBingNewsRss(query) {
  try {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const xml = await res.text();
    const matches = [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<description>([\s\S]*?)<\/description>(?:[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>)?(?:[\s\S]*?<News:Source>([\s\S]*?)<\/News:Source>)?[\s\S]*?<\/item>/g)];

    return matches.slice(0, 5).map((m, idx) => {
      const title = decodeHtmlEntities(m[1]).trim();
      const targetUrl = extractBingTargetUrl(m[2]);
      const desc = stripHtmlPreserveCode(decodeHtmlEntities(m[3])).slice(0, 550);
      const pubDate = m[4] ? decodeHtmlEntities(m[4]).trim() : '';
      const sourceName = m[5] ? decodeHtmlEntities(m[5]).trim() : 'Global News';
      return {
        source: `Live News (${sourceName})`,
        title,
        snippet: pubDate ? `${desc} (Published ${pubDate})` : desc,
        url: targetUrl,
        publishedAt: pubDate,
        priority: 9.0 - idx * 0.3
      };
    });
  } catch {
    return [];
  }
}

async function searchGoogleNewsRss(query) {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const xml = await res.text();
    const matches = [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>(?:[\s\S]*?<source[^>]*>([\s\S]*?)<\/source>)?[\s\S]*?<\/item>/g)];

    return matches.slice(0, 4).map((m, idx) => {
      const title = decodeHtmlEntities(m[1]).replace(/\s+-\s+[^-]+$/, '').trim();
      const pubName = m[4] ? decodeHtmlEntities(m[4]).trim() : 'World News';
      const pubDate = decodeHtmlEntities(m[3]).trim();
      return {
        source: `Live News (${pubName})`,
        title,
        snippet: `Headline reported by ${pubName} on ${pubDate}.`,
        url: decodeHtmlEntities(m[2]).trim(),
        publishedAt: pubDate,
        priority: 7.4 - idx * 0.3
      };
    });
  } catch {
    return [];
  }
}

async function searchWikipedia(query, { newsIntent = false } = {}) {
  try {
    const wikiQuery = newsIntent ? `2026 ${query}` : query;
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(wikiQuery)}&gsrlimit=5&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=9&format=json&origin=*`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));

    return pages
      .filter((p) => p.extract && p.extract.trim().length > 25)
      .map((p, idx) => ({
        source: 'Wikipedia Encyclopedia',
        title: p.title,
        snippet: p.extract.trim(),
        url: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/\s+/g, '_'))}`,
        priority: 8.6 - idx * 0.45
      }));
  } catch {
    return [];
  }
}

async function searchWikibooks(query) {
  const runSearch = async (q) => {
    const url = `https://en.wikibooks.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=7&format=json&origin=*`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
    return pages
      .filter((p) => p.extract && p.extract.trim().length > 40)
      .map((p, idx) => ({
        source: 'Wikibooks How-To Guide',
        title: p.title,
        snippet: p.extract.trim().slice(0, 650),
        url: p.fullurl || `https://en.wikibooks.org/wiki/${encodeURIComponent(p.title.replace(/\s+/g, '_'))}`,
        priority: 9.5 - idx * 0.4
      }));
  };

  try {
    const stripped = String(query || '').replace(/\b(how to|how do i|how can i|steps to|in\s+[A-Z][a-z]+)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    const primaryQuery = stripped.length >= 4 ? stripped : query;
    let results = await runSearch(primaryQuery);
    if (results.length === 0 && primaryQuery !== query) {
      results = await runSearch(query);
    }
    return results;
  } catch {
    return [];
  }
}

async function searchStackExchangeSite(query, site = 'stackoverflow') {
  try {
    const focused = extractTopicTokens(query).filter((w) => !['write', 'create', 'make', 'example'].includes(w)).slice(0, 6).join(' ') || query;
    const fetchQs = async (extraFilter) => {
      const searchUrl = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=${encodeURIComponent(site)}&q=${encodeURIComponent(focused)}&pagesize=3&filter=withbody${extraFilter}`;
      const res = await fetchWithTimeout(searchUrl);
      if (!res.ok) return [];
      const data = await res.json();
      return data?.items || [];
    };

    let questions = await fetchQs('&accepted=True');
    if (questions.length === 0) {
      questions = await fetchQs('');
    }
    if (questions.length === 0) return [];

    const bestQ = questions.find((q) => q.is_answered && q.accepted_answer_id)
      || questions.find((q) => q.is_answered)
      || questions[0];

    let topAnswerText = '';
    if (bestQ && bestQ.question_id) {
      try {
        const ansUrl = `https://api.stackexchange.com/2.3/questions/${bestQ.question_id}/answers?order=desc&sort=votes&site=${encodeURIComponent(site)}&filter=withbody&pagesize=1`;
        const ansRes = await fetchWithTimeout(ansUrl);
        if (ansRes.ok) {
          const ansData = await ansRes.json();
          const ansBody = ansData?.items?.[0]?.body || '';
          topAnswerText = stripHtmlPreserveCode(ansBody).slice(0, 1400);
        }
      } catch {
        // Ignore secondary answer fetch issue
      }
    }

    const siteLabelMap = {
      stackoverflow: 'StackOverflow Q&A',
      superuser: 'SuperUser Tech Q&A',
      serverfault: 'ServerFault IT Q&A',
      money: 'Personal Finance & Business Q&A',
      workplace: 'Workplace & Career Q&A',
      biology: 'Biology Science Q&A',
      physics: 'Physics Q&A'
    };

    return questions.map((q) => ({
      source: siteLabelMap[site] || `StackExchange (${site})`,
      title: decodeHtmlEntities(q.title),
      snippet: bestQ && q.question_id === bestQ.question_id && topAnswerText
        ? `Top Community Answer (Score ${q.score}):\n${topAnswerText}`
        : stripHtmlPreserveCode(q.body || '').slice(0, 500),
      url: q.link,
      priority: bestQ && q.question_id === bestQ.question_id ? 9.3 : 8.0
    }));
  } catch {
    return [];
  }
}

async function searchOpenAlex(query) {
  try {
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=3`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.results || []).map((work, idx) => {
      const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);
      const journal = work.primary_location?.source?.display_name || 'Scholarly Publication';
      return {
        source: `Research (${journal}${work.publication_year ? `, ${work.publication_year}` : ''})`,
        title: work.title,
        snippet: abstract || `Published in ${journal} (${work.publication_year || 'Recent'}). Citations: ${work.cited_by_count || 0}.`,
        url: work.doi || work.id,
        priority: 7.4 - idx * 0.3
      };
    });
  } catch {
    return [];
  }
}

async function searchHackerNews(query, { recentFirst = false } = {}) {
  try {
    const endpoint = recentFirst ? 'search_by_date' : 'search';
    const hnUrl = `https://hn.algolia.com/api/v1/${endpoint}?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=3`;
    const res = await fetchWithTimeout(hnUrl);
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.hits || [])
      .filter((h) => h.title && (h.url || h.objectID))
      .map((h, idx) => ({
        source: 'Tech & Startup Web (HN)',
        title: h.title,
        snippet: h.story_text
          ? stripHtmlPreserveCode(h.story_text).slice(0, 450)
          : `${h.points || 0} points · ${h.num_comments || 0} comments.`,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        priority: 6.5 - idx * 0.3
      }));
  } catch {
    return [];
  }
}

async function searchDictionary(prompt) {
  const match = String(prompt || '').match(/^(?:define|meaning of|what does)\s+([a-zA-Z-]{2,32})(?:\s+mean)?\??$/i);
  if (!match) return [];
  try {
    const res = await fetchWithTimeout(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(match[1])}`);
    if (!res.ok) return [];
    const entries = await res.json();
    const first = entries?.[0];
    if (!first) return [];
    const meanings = (first.meanings || [])
      .slice(0, 2)
      .map((m) => `(${m.partOfSpeech}) ${m.definitions?.[0]?.definition || ''}`)
      .filter(Boolean)
      .join(' ');
    return [{
      source: 'English Dictionary',
      title: `Definition of "${first.word}"`,
      snippet: meanings,
      url: first.sourceUrls?.[0] || `https://en.wiktionary.org/wiki/${encodeURIComponent(first.word)}`,
      priority: 9.6
    }];
  } catch {
    return [];
  }
}

/**
 * Main Whole-Internet Search Orchestrator
 */
async function searchInternet(prompt, { capability = 'general', maxResults = 8 } = {}) {
  const cleanQuery = optimizeSearchQuery(prompt);
  if (!cleanQuery) {
    return { query: '', directAnswer: null, results: [], citations: [] };
  }

  const mathResult = evaluateSafeMath(prompt);
  if (mathResult) {
    return {
      query: cleanQuery,
      directAnswer: `${mathResult.expression} = **${mathResult.result}**`,
      results: [{
        source: 'Exact Calculation Engine',
        title: `Calculation: ${mathResult.expression}`,
        snippet: `Result: ${mathResult.result}`,
        url: '',
        priority: 10
      }],
      citations: []
    };
  }

  const lowerPrompt = String(prompt || '').toLowerCase();
  const isCoding = capability === 'coding' ||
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
    searchTavily(cleanQuery),
    searchSerper(cleanQuery),
    searchBrave(cleanQuery),
    searchDuckDuckGo(cleanQuery),
    searchWikipedia(cleanQuery, { newsIntent: isRecentNews && /\bnews|latest|today\b/i.test(lowerPrompt) }),
    searchDictionary(prompt)
  ];

  // Query Bing News & Google News for current events, recent news, or general how-to web topics (never overriding historical 2022/2020 queries)
  if (isRecentNews || isHowTo || isBusinessFinance) {
    tasks.push(searchBingNewsRss(cleanQuery));
  }
  if (isRecentNews) {
    tasks.push(searchGoogleNewsRss(cleanQuery));
  }
  if (isHowTo || isBusinessFinance) {
    tasks.push(searchWikibooks(cleanQuery), searchStackExchangeSite(cleanQuery, 'money'));
  }
  if (isCoding) {
    tasks.push(searchStackExchangeSite(cleanQuery, 'stackoverflow'), searchHackerNews(cleanQuery));
  } else if (isTechSupport) {
    tasks.push(searchStackExchangeSite(cleanQuery, 'superuser'));
  } else if (isRecentNews) {
    tasks.push(searchHackerNews(cleanQuery, { recentFirst: true }));
  }
  if (isAcademicQuery && !isRecentNews) {
    tasks.push(searchOpenAlex(cleanQuery));
  }

  const settled = await Promise.allSettled(tasks);
  const queryTokens = extractTopicTokens(cleanQuery);
  const candidates = [];

  for (const res of settled) {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      for (const item of res.value) {
        const finalScore = computeRelevanceBoost(item, queryTokens, { newsIntent: isRecentNews });
        if (finalScore > 0) {
          candidates.push({ ...item, _score: finalScore });
        }
      }
    }
  }

  // Deduplicate by URL / Title
  const seen = new Set();
  const deduped = [];
  for (const item of candidates.sort((a, b) => b._score - a._score)) {
    const key = (item.url || item.title || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  const topResults = deduped.slice(0, maxResults);
  const citations = topResults
    .filter((r) => r.url)
    .map((r) => ({
      title: `${r.title} — ${r.source}`,
      url: r.url,
      source: r.source
    }));

  return {
    query: cleanQuery,
    directAnswer: null,
    results: topResults,
    citations
  };
}

/** Formats live internet results cleanly for natural reading when LLM API keys are absent. */
function formatWebSearchSynthesis({ prompt, webSearch, providerName }) {
  if (webSearch.directAnswer) {
    return `${webSearch.directAnswer}\n\nComputed directly via AfriVertex calculation engine.`;
  }

  const results = webSearch.results || [];
  if (results.length === 0) {
    return [
      `I searched across live internet sources for **"${prompt}"**, but did not find strong structured snippets for those exact terms.`,
      `Try rephrasing with clearer keywords, or add your **OPENAI_API_KEY**, **ANTHROPIC_API_KEY**, **DEEPSEEK_API_KEY**, **GEMINI_API_KEY**, or **PERPLEXITY_API_KEY** inside \`ai-server/.env\` for full conversational reasoning across every topic.`
    ].join('\n\n');
  }

  const lead = results[0];
  const supporting = results.slice(1, 5);
  const parts = [];

  parts.push(`**${lead.title}**`);
  parts.push(lead.snippet);

  if (supporting.length > 0) {
    const bullets = supporting.map((item) => {
      const cleanSnippet = String(item.snippet || '').replace(/\s+/g, ' ').trim();
      const shortSnippet = cleanSnippet.length > 420 ? `${cleanSnippet.slice(0, 420)}...` : cleanSnippet;
      return `- **${item.title}** (*${item.source}*): ${shortSnippet}`;
    });
    parts.push(`### Additional Internet Sources\n${bullets.join('\n')}`);
  }

  parts.push(
    `*Retrieved live from internet sources for **${providerName}**. To add full conversational LLM reasoning from ChatGPT / Claude / DeepSeek / Gemini / Perplexity on top of these live web results, add your key(s) inside \`ai-server/.env\` and start the Express server.*`
  );

  return parts.join('\n\n');
}

module.exports = {
  searchInternet,
  formatWebSearchSynthesis,
  optimizeSearchQuery,
  evaluateSafeMath,
  computeRelevanceBoost
};
