// Builds the conversation (prompt + context + per-chat memory) and asks Groq for a reply.
const { shuffle } = require('./groqRouter');

const FALLBACK_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];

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
  async reply(chatId, userText, contextInfo = '') {
    const s = this.settings.get();
    const history = chatId ? this.histories.get(chatId) || [] : [];
    history.push({ role: 'user', content: userText });

    // Put "who is this chat with" at the END of the system prompt, where models weigh it most.
    let system = this.prompts.current().text;
    if (contextInfo) system += `\n\n## CURRENT CHAT (most important)\n${contextInfo}`;
    const messages = [{ role: 'system', content: system }, ...history];

    const result = await this.router.chat(messages, { temperature: s.temperature, max_tokens: s.maxTokens });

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
