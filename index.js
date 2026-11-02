require('dotenv').config();

const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { Pool } = require('pg');
const { Client, RemoteAuth } = require('whatsapp-web.js');
const { PgStore } = require('./pgStore');
const { GroqRouter } = require('./groqRouter');

// ---------- Config ----------
// Used only if GROQ_MODELS is empty AND fetching the model list from Groq fails.
const FALLBACK_MODELS = [
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant',
];

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;

const PORT = env('PORT', '3000');
const DATABASE_URL = env('DATABASE_URL');
const GROQ_API_KEY = env('GROQ_API_KEY');
const ADMIN_KEY = env('ADMIN_KEY');
const ENV_MODELS = env('GROQ_MODELS').split(',').map((m) => m.trim()).filter(Boolean);
// Prompt priority: SYSTEM_PROMPT in env -> prompt.txt file -> built-in default
const DEFAULT_PROMPT =
  'You are a helpful, friendly WhatsApp assistant. Keep replies short and clear. Reply in the same language the user writes in.';
function loadPrompt() {
  if (env('SYSTEM_PROMPT')) return { text: env('SYSTEM_PROMPT'), from: '.env SYSTEM_PROMPT' };
  try {
    const text = require('fs').readFileSync(path.join(__dirname, 'prompt.txt'), 'utf8').trim();
    if (text) return { text, from: 'prompt.txt' };
  } catch {}
  return { text: DEFAULT_PROMPT, from: 'default' };
}
const { text: SYSTEM_PROMPT, from: PROMPT_SOURCE } = loadPrompt();
console.log(`System prompt loaded from ${PROMPT_SOURCE}`);
const REPLY_IN_GROUPS = env('REPLY_IN_GROUPS', 'false') === 'true';
const HISTORY_LENGTH = Number(env('HISTORY_LENGTH', '10')) || 10;
// Only reply to these numbers (digits only, with country code). Empty = reply to everyone.
const ALLOWED_NUMBERS = env('ALLOWED_NUMBERS')
  .split(',')
  .map((n) => n.replace(/\D/g, ''))
  .filter(Boolean);

const missing = Object.entries({ DATABASE_URL, GROQ_API_KEY, ADMIN_KEY }).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`Missing required env variables: ${missing.join(', ')} (see .env.example)`);
  process.exit(1);
}

const ai = new GroqRouter({ apiKey: GROQ_API_KEY, models: ENV_MODELS });

// If GROQ_MODELS is set -> use exactly those. Otherwise -> fetch available models from Groq
// (random order, round-robin) and refresh the list every 6 hours.
async function setupModels() {
  if (ENV_MODELS.length) {
    console.log(`[groq] Using models from env: ${ENV_MODELS.join(', ')}`);
    return;
  }
  try {
    const models = await ai.discoverModels();
    console.log(`[groq] Available models (random order): ${models.join(', ')}`);
  } catch (err) {
    console.error(`[groq] Could not fetch model list (${err.message}) — using fallback list`);
    if (!ai.models.length) ai.setModels(FALLBACK_MODELS);
  }
}
setupModels();
if (!ENV_MODELS.length) setInterval(setupModels, 6 * 60 * 60 * 1000);

// ---------- State ----------
let latestQr = null;
let status = 'starting';
const histories = new Map(); // chatId -> [{ role, content }]

// ---------- Web server (health check for Render/UptimeRobot + QR page) ----------
const app = express();

app.get('/', (_req, res) => res.json({ ok: true, status }));

app.get('/qr', async (req, res) => {
  if (req.query.key !== ADMIN_KEY) return res.status(401).send('Unauthorized');
  if (status === 'ready') return res.send('<h2>✅ Already logged in. No QR needed.</h2>');
  if (!latestQr) {
    return res.send('<h2>QR not ready yet (status: ' + status + '). Refreshing…</h2><script>setTimeout(()=>location.reload(),5000)</script>');
  }
  const img = await QRCode.toDataURL(latestQr);
  res.send(`
    <html><body style="font-family:sans-serif;text-align:center;padding:24px">
      <h2>WhatsApp → Linked devices → Link a device</h2>
      <img src="${img}" style="width:300px;height:300px"/>
      <p>Status: ${status}. Page refreshes every 20s (QR changes).</p>
      <script>setTimeout(()=>location.reload(),20000)</script>
    </body></html>`);
});

app.listen(PORT, () => console.log(`HTTP server on port ${PORT}`));

// ---------- AI ----------
async function getAiReply(chatId, userText, contactInfo = '') {
  const history = histories.get(chatId) || [];
  history.push({ role: 'user', content: userText });

  const system = [{ role: 'system', content: SYSTEM_PROMPT }];
  if (contactInfo) system.push({ role: 'system', content: contactInfo });

  const { text, model } = await ai.chat(
    [...system, ...history],
    { temperature: 0.7, max_tokens: 500 }
  );
  console.log(`[ai] replied with ${model}`);

  history.push({ role: 'assistant', content: text });
  histories.set(chatId, history.slice(-HISTORY_LENGTH));
  return text;
}

// ---------- Allowed numbers ----------
const lidToPhone = new Map(); // cache: "123@lid" -> "919876543210"

// WhatsApp IDs are either "919876543210@c.us" (phone) or "123456789@lid" (hidden id).
async function getSenderNumber(client, msg) {
  const id = msg.author || msg.from; // in groups, author is the actual sender
  if (id.endsWith('@c.us')) return id.split('@')[0];
  if (lidToPhone.has(id)) return lidToPhone.get(id);

  let number = '';
  try {
    const [res] = await client.getContactLidAndPhone([id]);
    number = (res?.pn || '').split('@')[0];
  } catch {}
  if (!number) {
    try {
      number = (await msg.getContact())?.number || '';
    } catch {}
  }
  number = number.replace(/\D/g, '');
  if (number) lidToPhone.set(id, number);
  return number;
}

function isAllowed(number) {
  if (!ALLOWED_NUMBERS.length) return true;
  if (!number) return false;
  // exact match, or allow entries written without country code (e.g. 9876543210)
  return ALLOWED_NUMBERS.some((n) => number === n || (n.length >= 7 && number.endsWith(n)));
}

// ---------- WhatsApp ----------
async function start() {
  const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));

  const dataPath = path.join(__dirname, '.wwebjs_auth');
  const store = new PgStore({ pool, dataPath });
  await store.init();
  console.log('Connected to Postgres (Neon)');

  const client = new Client({
    authStrategy: new RemoteAuth({
      clientId: 'groq-bot',
      store,
      dataPath,
      backupSyncIntervalMs: 300000, // re-save session every 5 min
    }),
    puppeteer: {
      headless: true,
      executablePath: env('PUPPETEER_EXECUTABLE_PATH') || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
        '--no-first-run',
        '--no-zygote',
        '--disable-background-networking',
        '--disable-default-apps',
        '--mute-audio',
        '--js-flags=--max-old-space-size=256',
      ],
    },
  });

  client.on('qr', (qr) => {
    latestQr = qr;
    status = 'waiting_for_qr_scan';
    console.log('QR received — open /qr?key=YOUR_ADMIN_KEY in your browser to scan it.');
  });

  client.on('authenticated', () => {
    status = 'authenticated';
    latestQr = null;
    console.log('Authenticated — saving session to Postgres in ~1 min, keep the server running');
  });

  client.on('remote_session_saved', () => console.log('Session saved to Postgres ✅ (safe to restart now)'));

  client.on('ready', () => {
    status = 'ready';
    console.log(`WhatsApp bot is ready 🚀 Models: ${ai.models.join(', ')}`);
    console.log(ALLOWED_NUMBERS.length ? `Replying only to: ${ALLOWED_NUMBERS.join(', ')}` : 'Replying to everyone');
  });

  client.on('auth_failure', (msg) => {
    status = 'auth_failure';
    console.error('Auth failure:', msg);
  });

  client.on('disconnected', (reason) => {
    status = 'disconnected';
    console.error('Disconnected:', reason, '— exiting in 10s so the host restarts it');
    setTimeout(() => process.exit(1), 10000);
  });

  client.on('message', async (msg) => {
    try {
      if (msg.fromMe || msg.isStatus || msg.from === 'status@broadcast') return;
      if (msg.type !== 'chat' || !msg.body?.trim()) return; // text messages only

      if (ALLOWED_NUMBERS.length) {
        const sender = await getSenderNumber(client, msg);
        if (!isAllowed(sender)) {
          console.log(`[skip] ${sender || msg.from} is not in ALLOWED_NUMBERS`);
          return;
        }
      }

      const chat = await msg.getChat();
      if (chat.isGroup && !REPLY_IN_GROUPS) return;

      chat.sendStateTyping().catch(() => {});
      // Tell the AI who it is talking to (saved contact name / WhatsApp profile name)
      let contactInfo = '';
      try {
        const c = await msg.getContact();
        const saved = c?.isMyContact ? c.name : '';
        const profile = c?.pushname || '';
        contactInfo = saved
          ? `You are chatting with "${saved}" (saved in the owner's contacts${profile && profile !== saved ? `, WhatsApp name "${profile}"` : ''}).`
          : `You are chatting with someone NOT saved in the owner's contacts${profile ? ` (WhatsApp name "${profile}")` : ''}. Treat them as someone he barely knows.`;
      } catch {}

      const reply = await getAiReply(msg.from, msg.body.trim(), contactInfo);
      if (reply) await msg.reply(reply);
    } catch (err) {
      console.error('Error handling message:', err?.message || err);
    }
  });

  await client.initialize();
}

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
