import { resolve, join } from 'node:path';
import type { Settings } from '../shared/types.ts';
import { PRODUCT_NAME } from '../shared/api.ts';
import { browserAt } from '../core/browser.ts';
import { createBot } from '../core/bot.ts';
import { bounded } from '../core/whatsapp.ts';
import { fileDataStore, fileSecretStore } from '../core/storage.ts';
import { createHttp } from './http.ts';
import { connectPostgres } from './postgres.ts';
import { version } from '../../package.json';

async function main() {
  try { process.loadEnvFile(); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }

  const env = process.env;
  const adminKey = env.ADMIN_KEY?.trim();
  if (!adminKey) throw new Error('Set ADMIN_KEY in the environment or .env before starting server mode.');
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const root = resolve(__dirname, '..', '..');
  const directory = resolve(env.DATA_DIR || join(root, 'data'));
  const databaseUrl = env.DATABASE_URL?.trim();
  const useRemote = Boolean(databaseUrl && env.SESSION_STORE !== 'local');
  const sessionDir = resolve(env.SESSION_DATA_DIR || (useRemote ? join(directory, 'remote-session') : join(directory, 'session')));
  const keys = Object.fromEntries(['groq', 'openai', 'openrouter', 'ollama', 'lmstudio'].flatMap(id => {
    const value = env[id.toUpperCase() + '_API_KEY']?.trim();
    return value ? [[id, value]] : [];
  }));
  const settingsDefaults: Partial<Settings> = {
    replyMode: env.ALLOWED_NUMBERS ? 'allowlist' : 'everyone',
    allowedNumbers: (env.ALLOWED_NUMBERS ?? '').split(',').filter(Boolean).map(number => ({ number, label: '' })),
    groupMode: env.REPLY_IN_GROUPS === 'true' ? 'all' : 'off',
    historyLength: env.HISTORY_LENGTH ? Number(env.HISTORY_LENGTH) : undefined,
  };
  const legacyDefaults = { ...settingsDefaults, models: env.GROQ_MODELS?.split(','), systemPrompt: env.SYSTEM_PROMPT };
  const database = databaseUrl ? await connectPostgres(databaseUrl, sessionDir) : null;
  const bot = await createBot({
    appInfo: { name: PRODUCT_NAME, version, mode: 'server', platform: process.platform },
    store: database?.data ?? fileDataStore(directory),
    secrets: fileSecretStore(join(directory, 'keys.json'), async value => value, async value => value, keys),
    browser: browserAt(join(directory, 'browsers')),
    personas: { builtinDir: join(root, 'personas'), extraDirs: [join(root, 'personas', 'local')],
      writableDir: join(directory, 'personas') },
    session: databaseUrl && useRemote ? { kind: 'postgres', connectionString: databaseUrl, dataPath: sessionDir }
      : { kind: 'local', dataPath: sessionDir },
    remoteStore: useRemote ? database?.remote : undefined,
    settingsDefaults: legacyDefaults, disableWhatsApp: env.DISABLE_WHATSAPP === 'true',
    noSandbox: env.STANDIN_BROWSER_NO_SANDBOX === 'true',
  });
  await bot.start();
  const http = createHttp({ bot, adminKey, renderer: join(root, 'dist', 'renderer'), secureCookie: env.ADMIN_COOKIE_SECURE === 'true' });
  const host = env.HOST || '127.0.0.1';
  const server = http.app.listen(port, host, () => console.info('Stand-In dashboard listening on http://' + host + ':' + port));
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    http.close();
    server.close();
    server.closeAllConnections();
    await bot.shutdown();
    if (database) await bounded(database.close(), 3000, 'Database shutdown timed out.').catch(() => {});
    process.exit(process.exitCode ?? 0);
  }
  server.on('error', error => {
    console.error('Unable to listen:', error.message);
    process.exitCode = 1;
    void close();
  });
  process.once('SIGINT', () => void close());
  process.once('SIGTERM', () => void close());
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Server startup failed.');
  process.exit(1);
});
