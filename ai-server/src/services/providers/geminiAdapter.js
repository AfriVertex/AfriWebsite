/**
 * Google Gemini REST API Adapter
 * Supports multimodal vision, spreadsheet/data reasoning, and high-context synthesis.
 */

'use strict';

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function callGemini({ apiKey, model, systemPrompt, messages, attachment = null, temperature = 0.65, maxTokens = 2400, timeoutMs = 45000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const contents = messages.map((msg, idx) => {
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts = [{ text: String(msg.content || '') }];
    const isLastUser = idx === messages.length - 1 && role === 'user';
    if (isLastUser && attachment && attachment.dataUrl && attachment.type === 'image') {
      const parsed = parseDataUrl(attachment.dataUrl);
      if (parsed) {
        parts.push({ inlineData: parsed });
      }
    }
    return { role, parts };
  });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens
        }
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error?.message || `Gemini HTTP ${response.status}`);
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();

    return {
      text,
      citations: [],
      modelUsed: model,
      usage: data?.usageMetadata || null
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { callGemini };
