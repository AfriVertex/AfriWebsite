/**
 * Anthropic Claude Adapter (Messages API v1)
 * Specialized for long document synthesis, analytical precision, and natural prose.
 */

'use strict';

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mediaType: match[1], data: match[2] };
}

async function callClaude({ apiKey, model, systemPrompt, messages, attachment = null, temperature = 0.65, maxTokens = 2400, timeoutMs = 45000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const formattedMessages = messages.map((msg, idx) => {
    const role = msg.role === 'assistant' ? 'assistant' : 'user';
    const isLastUser = idx === messages.length - 1 && role === 'user';
    if (isLastUser && attachment && attachment.dataUrl && attachment.type === 'image') {
      const parsed = parseDataUrl(attachment.dataUrl);
      if (parsed) {
        return {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: parsed.mediaType,
                data: parsed.data
              }
            },
            { type: 'text', text: String(msg.content || '') }
          ]
        };
      }
    }
    return { role, content: String(msg.content || '') };
  });

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: formattedMessages
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error?.message || `Anthropic HTTP ${response.status}`);
    }

    const text = Array.isArray(data?.content)
      ? data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
      : '';

    return {
      text,
      citations: [],
      modelUsed: data?.model || model,
      usage: data?.usage || null
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { callClaude };
