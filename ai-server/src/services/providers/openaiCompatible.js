/**
 * Shared OpenAI-Compatible Chat Completions Client
 * Powers ChatGPT (OpenAI), DeepSeek, Perplexity (with web citations), and Open-Source endpoints
 * (OpenRouter, Groq, Together, Ollama) without duplicating HTTP transport logic.
 */

'use strict';

function buildOpenAIMessages(systemPrompt, messages, attachment) {
  const formatted = [{ role: 'system', content: systemPrompt }];

  const total = messages.length;
  messages.forEach((msg, index) => {
    const isLastUser = index === total - 1 && msg.role === 'user';
    if (isLastUser && attachment && attachment.dataUrl && attachment.type === 'image') {
      formatted.push({
        role: 'user',
        content: [
          { type: 'text', text: msg.content },
          { type: 'image_url', image_url: { url: attachment.dataUrl } }
        ]
      });
    } else {
      formatted.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: String(msg.content || '')
      });
    }
  });

  return formatted;
}

async function callOpenAICompatible({
  endpoint,
  apiKey,
  model,
  systemPrompt,
  messages,
  attachment = null,
  temperature = 0.65,
  maxTokens = 2048,
  extraHeaders = {},
  timeoutMs = 45000
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: buildOpenAIMessages(systemPrompt, messages, attachment),
        temperature,
        max_tokens: maxTokens
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data?.error?.message || data?.message || `HTTP ${response.status}`;
      throw new Error(errMsg);
    }

    const content = data?.choices?.[0]?.message?.content || '';
    const citations = Array.isArray(data?.citations) ? data.citations : [];

    return {
      text: String(content).trim(),
      citations,
      modelUsed: data?.model || model,
      usage: data?.usage || null
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  callOpenAICompatible
};
