// llm.js — routes LLM calls through the server-side /api/snap endpoint.
// The API key is stored on the server in .env — never sent from the client.

function getLLMConfig() {
  const defaults = {
    provider:    'anthropic',
    endpointUrl: '',
    modelName:   'claude-opus-4-6',
  };
  try {
    const stored = localStorage.getItem('llmConfig');
    if (stored) {
      const p = JSON.parse(stored);
      return {
        provider:    p.provider    || defaults.provider,
        endpointUrl: p.endpointUrl || defaults.endpointUrl,
        modelName:   p.modelName   || defaults.modelName,
      };
    }
  } catch (e) { /* malformed JSON — use defaults */ }
  return defaults;
}

async function callLLM(messages, system = '') {
  const config = getLLMConfig();

  // Get Firebase ID token (works for both anonymous and named users)
  let token = null;
  try {
    const user = firebase.auth().currentUser;
    if (user) token = await user.getIdToken();
  } catch (e) { /* ignore */ }

  const res = await fetch('/api/snap', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({
      messages,
      system,
      provider:    config.provider,
      endpointUrl: config.endpointUrl,
      modelName:   config.modelName,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Server error HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.content;
}
