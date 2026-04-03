// llm.js — provider-agnostic LLM API wrapper.
//
// Exposes a single function:
//   callLLM(messages, system)
//
// `messages` is an array in Anthropic format:
//   [{ role, content: string | [{type:"text",text} | {type:"image",source:{...}}] }]
//
// `system` is an optional system-prompt string (top-level field for Anthropic;
//   prepended as a {role:"system"} message for OpenAI).
//
// Provider, endpoint, API key and model are read from localStorage key "llmConfig".
// Falls back to config.js constants (ANTHROPIC_API_KEY etc.) when no stored config exists.

// ── Config helpers ────────────────────────────────────────────────

function getLLMConfig() {
  const defaults = {
    provider:    'anthropic',
    endpointUrl: 'https://api.anthropic.com/v1/messages',
    apiKey:      (typeof ANTHROPIC_API_KEY !== 'undefined') ? ANTHROPIC_API_KEY : '',
    modelName:   'claude-opus-4-6',
  };
  try {
    const stored = localStorage.getItem('llmConfig');
    if (stored) {
      const p = JSON.parse(stored);
      return {
        provider:    p.provider    || defaults.provider,
        endpointUrl: p.endpointUrl || defaults.endpointUrl,
        // apiKey may legitimately be empty string, so only fall back on undefined
        apiKey:      (p.apiKey !== undefined) ? p.apiKey : defaults.apiKey,
        modelName:   p.modelName   || defaults.modelName,
      };
    }
  } catch (e) { /* malformed JSON — use defaults */ }
  return defaults;
}

// ── Main entry point ──────────────────────────────────────────────

async function callLLM(messages, system = '') {
  const config = getLLMConfig();
  if (config.provider === 'openai') {
    return _callOpenAI(messages, system, config);
  }
  return _callAnthropic(messages, system, config);
}

// ── Anthropic path ────────────────────────────────────────────────

async function _callAnthropic(messages, system, config) {
  const body = {
    model:      config.modelName,
    max_tokens: 4096,
    messages,
  };
  if (system) body.system = system;

  let res;
  try {
    res = await fetch(config.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type':                            'application/json',
        'x-api-key':                               config.apiKey,
        'anthropic-version':                       '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error('Network error reaching Anthropic API: ' + e.message);
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Anthropic API error HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.content[0].text;
}

// ── OpenAI path ───────────────────────────────────────────────────

// Translates Anthropic-format messages to OpenAI chat completions format.
function _toOpenAIMessages(messages, system) {
  const result = [];

  if (system) {
    result.push({ role: 'system', content: system });
  }

  for (const msg of messages) {
    // Assistant turns are stored as plain strings in conversationHistory
    if (typeof msg.content === 'string') {
      result.push({ role: msg.role, content: msg.content });
      continue;
    }

    const blocks     = msg.content;
    const hasImages  = blocks.some(b => b.type === 'image');

    if (!hasImages) {
      // Text-only turn — collapse to a single string
      result.push({
        role:    msg.role,
        content: blocks.filter(b => b.type === 'text').map(b => b.text).join('\n'),
      });
    } else {
      // Mixed text + image — use OpenAI vision array format
      const parts = [];
      for (const b of blocks) {
        if (b.type === 'text') {
          parts.push({ type: 'text', text: b.text });
        } else if (b.type === 'image') {
          parts.push({
            type:      'image_url',
            image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` },
          });
        }
      }
      result.push({ role: msg.role, content: parts });
    }
  }

  return result;
}

async function _callOpenAI(messages, system, config) {
  const openAIMessages = _toOpenAIMessages(messages, system);

  let res;
  try {
    res = await fetch(config.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model:      config.modelName,
        max_tokens: 4096,
        messages:   openAIMessages,
      }),
    });
  } catch (e) {
    throw new Error('Network error reaching OpenAI-compatible endpoint: ' + e.message);
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.choices[0].message.content;
}
