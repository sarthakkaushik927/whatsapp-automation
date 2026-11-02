// Owns the whatsapp-web.js client lifecycle: start, restart, logout/relink, status, QR.
const fs = require('fs');
const path = require('path');
const { Client, RemoteAuth } = require('whatsapp-web.js');

const CLIENT_ID = 'groq-bot';
const SESSION_NAME = `RemoteAuth-${CLIENT_ID}`;
const SESSION_BACKUP_MS = 6 * 60 * 60 * 1000; // re-save every 6h (only uploaded if changed)

const CHROME_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-extensions',
  '--no-first-run',
  '--no-zygote',
  // big memory saving for small Linux servers; unstable on Windows/macOS desktop Chrome
  ...(process.platform === 'linux' ? ['--single-process'] : []),
  '--disable-background-networking',
  '--disable-default-apps',
  '--mute-audio',
  '--renderer-process-limit=1',
  '--disable-features=site-per-process,Translate,MediaRouter,OptimizationHints',
  '--disable-site-isolation-trials',
  '--disk-cache-size=1',
  '--blink-settings=imagesEnabled=false', // no profile photos/stickers: the bot only needs text
  '--disable-software-rasterizer',
  '--disable-accelerated-2d-canvas',
  '--disable-notifications',
  '--disable-sync',
  '--disable-component-update',
  '--disable-breakpad',
  '--no-default-browser-check',
  '--js-flags=--max-old-space-size=256',
];

class WhatsAppManager {
  constructor({ store, dataPath, chromePath, disabled, log }) {
    this.store = store;
    this.dataPath = dataPath;
    this.chromePath = chromePath;
    this.disabled = disabled;
    this.log = log;

    this.client = null;
    this.status = disabled ? 'disabled' : 'starting';
    this.qr = null;
    this.me = null;
    this.myIds = new Set();
    this.busy = false;
    this.manual = false;
    this.messageHandler = null;
    this.onLoggedOut = () => {};
  }

  onMessage(handler) {
    this.messageHandler = handler;
  }

  isReady() {
    return this.status === 'ready' && Boolean(this.client);
  }

  info() {
    return { status: this.status, me: this.me, busy: this.busy, hasQr: Boolean(this.qr) };
  }

  createClient() {
    const c = new Client({
      authStrategy: new RemoteAuth({
        clientId: CLIENT_ID,
        store: this.store,
        dataPath: this.dataPath,
        backupSyncIntervalMs: SESSION_BACKUP_MS,
      }),
      // Render free has 0.1 CPU, so WhatsApp Web can take minutes to load — allow generous timeouts.
      authTimeoutMs: 180000,
      puppeteer: { headless: true, executablePath: this.chromePath, args: CHROME_ARGS, timeout: 180000, protocolTimeout: 300000 },
    });

    c.on('qr', (qr) => {
      this.qr = qr;
      this.status = 'qr';
    });
    c.on('authenticated', () => {
      this.status = 'authenticated';
      this.qr = null;
      this.log.add('system', { text: 'WhatsApp authenticated' });
    });
    c.on('remote_session_saved', () => this.log.add('system', { text: 'WhatsApp session saved to database' }));
    c.on('ready', () => this.handleReady(c));
    c.on('auth_failure', (m) => {
      this.status = 'auth_failure';
      this.log.add('error', { text: `WhatsApp auth failure: ${m}` });
    });
    c.on('disconnected', (reason) => {
      if (this.manual || c !== this.client) return;
      this.status = 'disconnected';
      this.log.add('error', { text: `WhatsApp disconnected (${reason}) — restarting` });
      setTimeout(() => this.restart(), 5000);
    });
    c.on('message', (msg) => this.messageHandler?.(c, msg));
    // Messages you send yourself only fire 'message_create'; pass on just the "Message yourself" chat.
    c.on('message_create', (msg) => {
      if (msg.fromMe && this.isSelfChat(msg)) this.messageHandler?.(c, msg, { self: true });
    });
    return c;
  }

  isSelfChat(msg) {
    return this.myIds.has(msg.from) && this.myIds.has(msg.to);
  }

  async handleReady(c) {
    this.status = 'ready';
    this.me = { number: c.info?.wid?.user || '', name: c.info?.pushname || '' };
    this.myIds = new Set([c.info?.wid?._serialized].filter(Boolean));
    try {
      const [r] = await c.getContactLidAndPhone([c.info.wid._serialized]);
      if (r?.lid) this.myIds.add(r.lid);
    } catch {}
    this.log.add('system', { text: `WhatsApp ready as ${this.me.name} (+${this.me.number})` });
    this.ensureSessionSaved(c);
  }

  // RemoteAuth saves the session once, ~60s after login. That copy can fail if Chrome is
  // rewriting its database at the same moment, and the next try would be hours later.
  // So: check, and retry the save a few times until it is in the database.
  async ensureSessionSaved(c) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(90000);
    for (let attempt = 1; attempt <= 6 && c === this.client; attempt++) {
      if (await this.store.sessionExists({ session: SESSION_NAME }).catch(() => false)) return;
      try {
        await c.authStrategy.storeRemoteSession({ emit: true });
      } catch (err) {
        this.log.add('error', { text: `Session save attempt ${attempt} failed (${err.code || err.message}); retrying` });
      }
      await sleep(30000);
    }
  }

  start() {
    if (this.disabled) return;
    const c = this.createClient();
    this.client = c;
    this.status = 'starting';
    c.initialize().catch((err) => {
      if (c !== this.client) return;
      this.status = 'error';
      this.log.add('error', { text: `WhatsApp failed to start: ${err?.message || err}. Retrying in 30s` });
      setTimeout(() => c === this.client && this.restart(), 30000);
    });
  }

  async stop() {
    const c = this.client;
    this.client = null;
    this.me = null;
    this.qr = null;
    if (c) await c.destroy().catch(() => {});
  }

  async restart() {
    if (this.busy || this.disabled) return;
    this.busy = true;
    try {
      this.log.add('system', { text: 'Restarting WhatsApp…' });
      await this.stop();
      this.start();
    } finally {
      this.busy = false;
    }
  }

  async logoutAndRelink() {
    if (this.busy || this.disabled) return;
    this.busy = true;
    this.manual = true;
    try {
      this.log.add('system', { text: 'Logging out of WhatsApp…' });
      this.status = 'logging_out';
      if (this.client && this.me) await this.client.logout().catch(() => {});
      await this.stop();
      await this.store.delete({ session: SESSION_NAME }).catch(() => {});
      fs.rmSync(path.join(this.dataPath, SESSION_NAME), { recursive: true, force: true });
      this.onLoggedOut();
      this.log.add('system', { text: 'Logged out. Scan the new QR code to link a number.' });
    } finally {
      this.manual = false;
      this.busy = false;
    }
    this.start();
  }

  async listGroups() {
    if (!this.isReady()) throw Object.assign(new Error('WhatsApp is not connected yet'), { status: 409 });
    const chats = await this.client.getChats();
    return chats
      .filter((c) => c.isGroup)
      .map((c) => ({ id: c.id._serialized, name: c.name || c.id.user, members: c.participants?.length || 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}

module.exports = { WhatsAppManager };
