// Entry point: wires all modules together (composition root) and starts the server.
const express = require('express');
const config = require('./config/env');
const { createPool } = require('./db/pool');
const { PgStore } = require('./db/pgSessionStore');
const { Settings } = require('./services/settingsService');
const { GroqRouter } = require('./services/groqRouter');
const { PromptService } = require('./services/promptService');
const { AiService } = require('./services/aiService');
const { ActivityLog } = require('./services/activityLog');
const { SenderResolver } = require('./whatsapp/senderResolver');
const { WhatsAppManager } = require('./whatsapp/whatsappManager');
const { MessageHandler, STYLE_RULES } = require('./whatsapp/messageHandler');
const { createAuth } = require('./http/auth');
const { createApiRouter } = require('./http/routes');

async function main() {
  const pool = createPool(config.databaseUrl);
  const log = new ActivityLog();
  const store = new PgStore({ pool, dataPath: config.paths.sessionData });
  const settings = new Settings(pool, config.settingsDefaults);
  const prompts = new PromptService({ settings, promptFile: config.paths.promptFile });
  const ai = new AiService({ router: new GroqRouter({ apiKey: config.groqApiKey }), settings, prompts, log });
  const senders = new SenderResolver();
  const whatsapp = new WhatsAppManager({
    store,
    dataPath: config.paths.sessionData,
    localPath: config.paths.localSession,
    sessionStore: config.sessionStore,
    chromePath: config.chromePath,
    disabled: config.disableWhatsapp,
    log,
  });
  const handler = new MessageHandler({ settings, ai, senders, whatsapp, log });
  whatsapp.onMessage((client, msg, opts) => handler.handle(client, msg, opts));
  whatsapp.onLoggedOut = () => {
    ai.clearMemory();
    senders.clear();
  };

  await store.init();
  await settings.load();
  await ai.refreshModels();
  setInterval(() => ai.refreshModels(), 6 * 60 * 60 * 1000);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '200kb' }));
  app.get('/health', (_req, res) => res.json({ ok: true, whatsapp: whatsapp.status }));
  app.use('/api', createApiRouter({ auth: createAuth(config.adminKey), settings, ai, prompts, whatsapp, senders, log, styleRules: STYLE_RULES }));
  app.use(express.static(config.paths.frontend));

  app.listen(config.port, () => console.log(`Dashboard on http://localhost:${config.port}`));
  log.add('system', { text: `Bot started. Prompt from ${prompts.current().source}. Models: ${ai.modelInfo().active.join(', ')}` });
  whatsapp.start();
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
