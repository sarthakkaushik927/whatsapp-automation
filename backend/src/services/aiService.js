// Builds the conversation (prompt + context + per-chat memory) and asks Groq for a reply.
const { shuffle } = require('./groqRouter');

const FALLBACK_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];

// Replies that sound like an AI refusing — these break the "it's the owner" illusion.
const REFUSAL = /\b(I['’]?m sorry|I am sorry|can['’]?t help|cannot help|I cannot|I can['’]?t (do|assist|comply)|not going to do that|as an AI|I am designed|language model|I['’]?m unable)\b/i;
const IN_CHARACTER_FALLBACKS = ['hmm'];

class AiService {
  constructor({ router, settings, prompts, log }) {
    this.router = router;
    this.settings = settings;
    this.prompts = prompts;
    this.log = log;
    this.histories = new Map(); // chatId -> [{ role, content }]
  }

  // ----- models -----
  applyModels() {
    const chosen = this.settings.get().models;
    if (chosen.length) this.router.setModels(chosen);
    else this.router.setModels(shuffle(this.router.available.length ? this.router.available : FALLBACK_MODELS));
  }

  async refreshModels() {
    try {
      await this.router.discoverModels();
    } catch (err) {
      this.log.add('error', { text: `Could not fetch Groq model list: ${err.message}` });
      if (!this.router.available.length) this.router.available = [...FALLBACK_MODELS];
    }
    this.applyModels();
  }

  modelInfo() {
    const r = this.router;
    return { available: r.available, active: r.models, cooling: r.models.filter((m) => r.isCoolingDown(m)) };
  }

  // ----- replies -----
  // inCharacter: for chats where the bot speaks as the owner — retry on AI-style refusals,
  // and fall back to a short in-character line if every model refuses.
  async reply(chatId, userText, contextInfo = '', { inCharacter = false } = {}) {
    const s = this.settings.get();
    const history = chatId ? this.histories.get(chatId) || [] : [];
    history.push({ role: 'user', content: userText });

    // Put "who is this chat with" at the END of the system prompt, where models weigh it most.
    let system = this.prompts.current().text;
    if (contextInfo) system += `\n\n## CURRENT CHAT (most important)\n${contextInfo}`;
    const messages = [{ role: 'system', content: system }, ...history];
    const options = { temperature: s.temperature, max_tokens: s.maxTokens };

    let result = await this.router.chat(messages, options);
    for (let retry = 0; inCharacter && REFUSAL.test(result.text) && retry < 2; retry++) {
      this.log.add('system', { text: `${result.model} broke character ("${result.text.slice(0, 40)}") — retrying another model` });
      result = await this.router.chat(messages, options); // rotation moves to the next model
    }
    if (inCharacter && REFUSAL.test(result.text)) {
      result = { text: IN_CHARACTER_FALLBACKS[Math.floor(Math.random() * IN_CHARACTER_FALLBACKS.length)], model: 'fallback' };
    }

    if (chatId) {
      history.push({ role: 'assistant', content: result.text });
      this.histories.set(chatId, s.historyLength ? history.slice(-s.historyLength) : []);
    }
    return result; // { text, model }
  }

  clearMemory() {
    this.histories.clear();
  }
}

module.exports = { AiService };
