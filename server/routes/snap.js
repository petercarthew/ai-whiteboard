const express = require('express');
const router  = express.Router();
const rateLimit = require('express-rate-limit');
const { requireAuth } = require('../middleware/auth');

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({ error: 'Too many requests — please wait a moment' });
  },
});

// ── Anthropic path ────────────────────────────────────────────────

async function callAnthropic(messages, system, modelName) {
  const fetch = (await import('node-fetch')).default;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured on the server');

  const body = { model: modelName || 'claude-opus-4-6', max_tokens: 4096, messages };
  if (system) body.system = system;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const status = res.status;
    if (status === 529) throw Object.assign(new Error('Anthropic API overloaded'), { status: 529 });
    throw Object.assign(
      new Error(err.error?.message || `Anthropic API error HTTP ${status}`),
      { status }
    );
  }

  const data = await res.json();
  return data.content[0].text;
}

// ── OpenAI translation + path ─────────────────────────────────────

function toOpenAIMessages(messages, system) {
  const result = [];
  if (system) result.push({ role: 'system', content: system });

  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      result.push({ role: msg.role, content: msg.content });
      continue;
    }
    const blocks = msg.content;
    const hasImages = blocks.some(b => b.type === 'image');
    if (!hasImages) {
      result.push({
        role: msg.role,
        content: blocks.filter(b => b.type === 'text').map(b => b.text).join('\n'),
      });
    } else {
      const parts = [];
      for (const b of blocks) {
        if (b.type === 'text') {
          parts.push({ type: 'text', text: b.text });
        } else if (b.type === 'image') {
          parts.push({ type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } });
        }
      }
      result.push({ role: msg.role, content: parts });
    }
  }
  return result;
}

async function callOpenAI(messages, system, endpointUrl, modelName) {
  const fetch = (await import('node-fetch')).default;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured on the server');

  const openAIMessages = toOpenAIMessages(messages, system);
  const url = endpointUrl || 'https://api.openai.com/v1/chat/completions';

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: modelName || 'gpt-4o', max_tokens: 4096, messages: openAIMessages }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(
      new Error(err.error?.message || `API error HTTP ${res.status}`),
      { status: res.status }
    );
  }

  const data = await res.json();
  return data.choices[0].message.content;
}

// ── POST /api/snap ────────────────────────────────────────────────

router.post('/', limiter, requireAuth, async (req, res) => {
  const { messages, system, provider, endpointUrl, modelName } = req.body;

  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  try {
    let text;
    if (provider === 'openai') {
      text = await callOpenAI(messages, system, endpointUrl, modelName);
    } else {
      text = await callAnthropic(messages, system, modelName);
    }
    res.json({ content: text });
  } catch (err) {
    const status = err.status || 500;
    console.error('[/api/snap] Error:', err.message);
    res.status(status).json({ error: err.message });
  }
});

module.exports = router;
