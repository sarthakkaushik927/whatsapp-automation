// Round-robin over several Groq models. If a model is rate-limited (429) or unavailable,
// it is put on cooldown and the next model is tried.
const Groq = require('groq-sdk');

// Excluded from auto rotation: non-chat models (speech, safety classifiers, agent systems)
// and models too weak to follow a long persona prompt (allam: small, Arabic-focused).
const NON_CHAT = /whisper|tts|playai|orpheus|guard|safeguard|compound|distil|allam/i;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class GroqRouter {
  constructor({ apiKey, models = [] }) {
    this.groq = new Groq({ apiKey, maxRetries: 0 });
    this.models = models; // models currently used in rotation
    this.available = []; // all chat models this API key can use
    this.index = 0;
    this.cooldownUntil = new Map(); // model -> timestamp(ms)
  }

  // Ask Groq which chat models this API key can use (sorted). Does not change the rotation.
  async discoverModels() {
    const res = await this.groq.models.list();
    const ids = (res.data || [])
      .filter((m) => m.active !== false && !NON_CHAT.test(m.id))
      .map((m) => m.id)
      .sort();
    if (!ids.length) throw new Error('Groq returned no chat models');
    this.available = ids;
    return ids;
  }

  isCoolingDown(model) {
    return (this.cooldownUntil.get(model) || 0) > Date.now();
  }

  setModels(models) {
    this.models = models;
    this.index = 0;
  }

  nextOrder() {
    // Start from the next model in rotation, then wrap around.
    const start = this.index;
    this.index = (this.index + 1) % this.models.length;
    return this.models.map((_, i) => this.models[(start + i) % this.models.length]);
  }

  cooldown(model, ms) {
    this.cooldownUntil.set(model, Date.now() + ms);
    console.warn(`[groq] ${model} on cooldown for ${Math.round(ms / 1000)}s`);
  }

  static retryAfterMs(err) {
    const h = err?.headers;
    const value = typeof h?.get === 'function' ? h.get('retry-after') : h?.['retry-after'];
    const secs = Number(value);
    return Number.isFinite(secs) && secs > 0 ? secs * 1000 : 60000;
  }

  async chat(messages, options = {}) {
    if (!this.models.length) throw new Error('No Groq models available');
    const order = this.nextOrder();
    const now = Date.now();
    let available = order.filter((m) => (this.cooldownUntil.get(m) || 0) <= now);
    // If every model is cooling down, try the one that frees up soonest anyway.
    if (!available.length) {
      available = [...order].sort((a, b) => this.cooldownUntil.get(a) - this.cooldownUntil.get(b)).slice(0, 1);
    }

    let lastErr;
    for (const model of available) {
      try {
        const res = await this.groq.chat.completions.create({ model, messages, ...options });
        let text = res.choices[0]?.message?.content || '';
        text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(); // strip reasoning tags (e.g. qwen)
        return { text, model };
      } catch (err) {
        lastErr = err;
        const status = err?.status;
        if (status === 429) {
          this.cooldown(model, GroqRouter.retryAfterMs(err));
        } else if (status === 404 || status === 400 || status === 403) {
          // model removed/decommissioned or not allowed — skip it for 1 hour
          console.warn(`[groq] ${model} failed (${status}): ${err.message}`);
          this.cooldown(model, 60 * 60 * 1000);
        } else if (status >= 500 || !status) {
          this.cooldown(model, 15000);
        } else {
          throw err;
        }
      }
    }
    throw lastErr || new Error('All Groq models failed');
  }
}

module.exports = { GroqRouter, shuffle };
