// Picks the system prompt: dashboard setting -> prompt.txt -> built-in default.
const fs = require('fs');

const DEFAULT_PROMPT =
  'You are a helpful, friendly WhatsApp assistant. Keep replies short and clear. Reply in the same language the user writes in.';

class PromptService {
  constructor({ settings, promptFile }) {
    this.settings = settings;
    this.promptFile = promptFile;
  }

  fromFile() {
    try {
      return fs.readFileSync(this.promptFile, 'utf8').trim();
    } catch {
      return '';
    }
  }

  current() {
    const fromDashboard = this.settings.get().systemPrompt.trim();
    if (fromDashboard) return { text: fromDashboard, source: 'dashboard' };
    const file = this.fromFile();
    if (file) return { text: file, source: 'prompt.txt' };
    return { text: DEFAULT_PROMPT, source: 'default' };
  }
}

module.exports = { PromptService };
