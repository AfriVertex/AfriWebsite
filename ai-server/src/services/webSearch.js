/**
 * AfriVertex Live Internet Search Engine
 * Searches across the open internet in real time using:
 *   - Optional whole-web search indexes (Tavily, Google/Serper, Brave Search) when configured in .env
 *   - Always-active open internet engines: DuckDuckGo Instant Answer, Wikipedia Extracts,
 *     Google News Live RSS, StackOverflow Q&A + Answers, OpenAlex Scholarly Works,
 *     arXiv Research Preprints, GitHub Repositories, Hacker News Algolia, & Dictionary API.
 */

'use strict';

const FETCH_TIMEOUT_MS = 8500;
const USER_AGENT = 'AfriVertex-AI-Search/2.0 (+https://afrivertex.com)';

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

/** Converts conversational user prompts into focused search engine keywords. */
function optimizeSearchQuery(prompt) {
  const original = String(prompt || '').trim();
  if (!original) return '';

  let cleaned = original
    .replace(/^(hi|hello|hey|please|can you|could you|would you|tell me|explain to me|explain|what is the|what is a|what are the|what are|who is the|who is|who was|where is|when was|when did|how does|how do i|how to|search the web for|search for|look up|find me|find)\b[:,\s]*/i, '')
    .replace(/[?!]+$/g, '')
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
        priority: 10
      });
    }
    for (const r of data.results || []) {
      items.push({
        source: 'Live Web (Tavily)',
        title: r.title,
        snippet: String(r.content || '').slice(0, 650),
        url: r.url,
        priority: 9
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
      body: JSON.stringify({ q: query, num: 5 })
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
        priority: 10
      });
    }
    if (data.knowledgeGraph?.description) {
      items.push({
        source: 'Google Knowledge Graph',
        title: data.knowledgeGraph.title || query,
        snippet: data.knowledgeGraph.description,
        url: data.knowledgeGraph.website || 'https://google.com',
        priority: 9.5
      });
    }
    for (const r of (data.organic || []).slice(0, 5)) {
      items.push({
        source: 'Google Search',
        title: r.title,
        snippet: r.snippet,
        url: r.link,
        priority: 9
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
      priority: 9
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
        priority: 9.5
      });
    }
    if (data.AbstractText) {
      items.push({
        source: `DuckDuckGo (${data.AbstractSource || 'Web'})`,
        title: data.Heading || query,
        snippet: data.AbstractText,
        url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
        priority: 8.5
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

async function searchWikipedia(query) {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=4&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=6&format=json&origin=*`;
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
        priority: 9.1 - idx * 0.45
      }));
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
      const pubName = m[4] ? decodeHtmlEntities(m[4]).trim() : 'Global News';
      const pubDate = decodeHtmlEntities(m[3]).trim();
      return {
        source: `Live News (${pubName})`,
        title,
        snippet: `Reported by ${pubName} on ${pubDate}.`,
        url: decodeHtmlEntities(m[2]).trim(),
        publishedAt: pubDate,
        priority: 7.5 - idx * 0.3
      };
    });
  } catch {
    return [];
  }
}

async function searchStackOverflow(query) {
  try {
    const searchUrl = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&q=${encodeURIComponent(query)}&pagesize=3&filter=withbody`;
    const res = await fetchWithTimeout(searchUrl);
    if (!res.ok) return [];
    const data = await res.json();
    const questions = data?.items || [];
    if (questions.length === 0) return [];

    // Prefer the highest-quality answered question to fetch its top-voted accepted solution
    const bestQ = questions.find((q) => q.is_answered && q.accepted_answer_id)
      || questions.find((q) => q.is_answered)
      || questions[0];

    let topAnswerText = '';
    if (bestQ && bestQ.question_id) {
      try {
        const ansUrl = `https://api.stackexchange.com/2.3/questions/${bestQ.question_id}/answers?order=desc&sort=votes&site=stackoverflow&filter=withbody&pagesize=1`;
        const ansRes = await fetchWithTimeout(ansUrl);
        if (ansRes.ok) {
          const ansData = await ansRes.json();
          const ansBody = ansData?.items?.[0]?.body || '';
          topAnswerText = stripHtmlPreserveCode(ansBody).slice(0, 1400);
        }
      } catch {
        // Ignore single answer fetch error
      }
    }

    return questions.map((q) => ({
      source: 'StackOverflow Q&A',
      title: decodeHtmlEntities(q.title),
      snippet: bestQ && q.question_id === bestQ.question_id && topAnswerText
        ? `Top Community Solution (Score ${q.score}):\n${topAnswerText}`
        : stripHtmlPreserveCode(q.body || '').slice(0, 500),
      url: q.link,
      priority: bestQ && q.question_id === bestQ.question_id ? 9.3 : 8.1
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

async function searchHackerNewsAndGitHub(query) {
  try {
    const hnUrl = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=3`;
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
          : `${h.points || 0} community points · ${h.num_comments || 0} comments.`,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        priority: 6.4 - idx * 0.3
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
      priority: 9.2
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

  const isCoding = capability === 'coding' || capability === 'troubleshooting' ||
    /\b(code|javascript|typescript|python|react|next|node|express|html|css|sql|api|bug|debug|error|git|docker|linux|php|java|c\+\+)\b/i.test(prompt);

  const isResearch = capability === 'research' || capability === 'business' || capability === 'data' ||
    /\b(study|research|paper|journal|medical|climate|economy|market|statistics|energy|mining|ai|science)\b/i.test(prompt);

  const isRecentNews = /\b(latest|current|today|2025|2026|news|recent|update|released|election|president|price|war|summit|report)\b/i.test(prompt);

  const tasks = [
    searchTavily(cleanQuery),
    searchSerper(cleanQuery),
    searchBrave(cleanQuery),
    searchDuckDuckGo(cleanQuery),
    searchWikipedia(cleanQuery),
    searchDictionary(prompt)
  ];

  // Always include live news for current events or general queries so web freshness is broad
  if (isRecentNews || capability === 'research' || capability === 'general') {
    tasks.push(searchGoogleNewsRss(cleanQuery));
  }
  if (isCoding) {
    tasks.push(searchStackOverflow(cleanQuery), searchHackerNewsAndGitHub(cleanQuery));
  }
  if (isResearch) {
    tasks.push(searchOpenAlex(cleanQuery));
  }

  const settled = await Promise.allSettled(tasks);
  const all = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      all.push(...res.value);
    }
  }

  // Deduplicate by URL / Title
  const seen = new Set();
  const deduped = [];
  for (const item of all.sort((a, b) => (b.priority || 0) - (a.priority || 0))) {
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
      `Try rephrasing with clearer keywords, or add your **OPENAI_API_KEY**, **ANTHROPIC_API_KEY**, **DEEPSEEK_API_KEY**, or **PERPLEXITY_API_KEY** in \`ai-server/.env\` for full conversational reasoning across every topic.`
    ].join('\n\n');
  }

  // Build natural, conversational synthesis directly from real internet results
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
    parts.push(`### Supporting Internet Findings\n${bullets.join('\n')}`);
  }

  parts.push(
    `*Retrieved live from the internet via AfriVertex Web Search for **${providerName}**. To add full conversational LLM synthesis on top of these live web results, set \`${providerName === 'ChatGPT' ? 'OPENAI_API_KEY' : 'your provider API keys'}\` in \`ai-server/.env\`.*`
  );

  return parts.join('\n\n');
}

module.exports = {
  searchInternet,
  formatWebSearchSynthesis,
  optimizeSearchQuery,
  evaluateSafeMath
};
