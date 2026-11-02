// Reads and validates environment variables in one place.
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
require('dotenv').config({ quiet: true, path: path.join(ROOT, '.env') });

const get = (k, d = '') => (process.env[k] ?? '').trim() || d;
const list = (k) => get(k).split(',').map((s) => s.trim()).filter(Boolean);

const config = {
  port: Number(get('PORT', '3000')),
  databaseUrl: get('DATABASE_URL'),
  groqApiKey: get('GROQ_API_KEY'),
  adminKey: get('ADMIN_KEY'),
  chromePath: get('PUPPETEER_EXECUTABLE_PATH') || undefined,
  disableWhatsapp: get('DISABLE_WHATSAPP') === 'true', // local dashboard testing only
  sessionStore: get('SESSION_STORE', 'database') === 'local' ? 'local' : 'database',

  paths: {
    root: ROOT,
    frontend: path.join(ROOT, 'frontend'),
    promptFile: path.join(ROOT, 'backend', 'prompt.txt'),
    sessionData: path.join(ROOT, '.wwebjs_auth'),
    localSession: path.join(ROOT, '.wwebjs_local'),
  },

  // Env values are only first-run defaults; dashboard settings (in Postgres) win afterwards.
  settingsDefaults: {
    replyMode: list('ALLOWED_NUMBERS').length ? 'allowlist' : 'everyone',
    allowedNumbers: list('ALLOWED_NUMBERS'),
    groupMode: get('REPLY_IN_GROUPS') === 'true' ? 'all' : 'off',
    models: list('GROQ_MODELS'),
    systemPrompt: get('SYSTEM_PROMPT'),
    historyLength: get('HISTORY_LENGTH', '10'),
  },
};

const missing = ['databaseUrl', 'groqApiKey', 'adminKey'].filter((k) => !config[k]);
if (missing.length) {
  console.error(`Missing required env variables: ${missing.join(', ')} (see .env.example)`);
  process.exit(1);
}

module.exports = config;
