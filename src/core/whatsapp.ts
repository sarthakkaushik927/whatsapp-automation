import { setTimeout as sleep } from 'node:timers/promises';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { CDP_WEBSOCKET_ENDPOINT_REGEX, launch } from '@puppeteer/browsers';
import type { Process } from '@puppeteer/browsers';
import QRCode from 'qrcode';
import WhatsApp from 'whatsapp-web.js';
import type { Store, Client, ClientOptions, Message, AuthStrategy } from 'whatsapp-web.js';
import type { GroupEntry, WhatsAppInfo } from '../shared/types.ts';
import type { ActivitySink, SessionConfig } from './ports.ts';
import { BOT_MARKER } from './rules.ts';
import type { Incoming } from './rules.ts';

// whatsapp-web.js supplies its serialized identifiers under this property.
// oxlint-disable eslint/no-underscore-dangle
const clientId = 'groq-bot';
// Loading a saved session makes WhatsApp Web sync existing chats, which can take minutes on a slow
// machine or a large account. These limits match what the original bot needed.
const startupLimit = 240_000;
const retryDelays = [30_000, 60_000, 120_000, 240_000];
const operationLimit = 5_000;
type Delivery = { message: Incoming; signal: AbortSignal; send: (text: string) => Promise<void>; typing: () => Promise<void>; clearTyping: () => Promise<void> };
interface BrowserRun {
  client: Client;
  auth: AuthStrategy;
  controller: AbortController;
  browser?: Process;
}

/** A short, specific reason for a failed start, instead of a generic message. */
export function startupFailure(error: unknown) {
  const text = error instanceof Error ? error.message : String(error ?? '');
  if (/timed out|timeout/i.test(text)) return 'WhatsApp Web took too long to load (' + text.split('\n')[0]!.slice(0, 160) + ').';
  if (/user data directory is already in use|SingletonLock|already running/i.test(text)) {
    return 'The WhatsApp session is in use by another Chrome window. Close it, then retry.';
  }
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|net::/i.test(text)) return 'No connection to WhatsApp Web. Check your internet.';
  if (/Failed to launch|spawn|ENOENT|EACCES/i.test(text)) return 'Chrome could not be started (' + text.split('\n')[0]!.slice(0, 160) + ').';
  return 'WhatsApp could not start: ' + (text.split('\n')[0]?.slice(0, 200) || 'unknown error') + '.';
}

function backupRemoteSession(auth: WhatsApp.RemoteAuth, store: Store, signal: AbortSignal, log: ActivitySink) {
  // The pinned library exposes the one-shot backup in its implementation but omits it from its types.
  const remote = auth as WhatsApp.RemoteAuth & { storeRemoteSession(options: { emit: boolean }): Promise<void> };
  let running = false;
  auth.afterAuthReady = async () => {
    if (running || signal.aborted) return;
    running = true;
    let saved = await Promise.resolve().then(() => store.sessionExists({ session: 'RemoteAuth-' + clientId })).catch(() => false);
    while (!signal.aborted) {
      await sleep(saved ? 15 * 60_000 : 60_000, undefined, { signal, ref: false }).catch(() => {});
      if (signal.aborted) return;
      try {
        await remote.storeRemoteSession({ emit: !saved });
        saved = true;
      } catch {
        if (!signal.aborted) log.add('error', { text: 'Could not save the remote WhatsApp session. The next backup will retry.' });
      }
    }
  };
}

export async function bounded<T>(work: Promise<T>, ms: number, error: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(error)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export function createWhatsApp(options: {
  session: SessionConfig;
  remoteStore?: Store;
  disabled: boolean;
  noSandbox?: boolean;
  /** Looks for the browser again before an automatic retry, like the Detect browser button. */
  findBrowser?: () => Promise<string | null>;
  log: ActivitySink;
  changed: () => void;
  onMessage: (delivery: Delivery) => Promise<void>;
}) {
  const { session, remoteStore, log, changed } = options;
  let state: WhatsAppInfo = { status: options.disabled ? 'disabled' : 'stopped', qr: null, me: null, busy: false, error: null };
  let run: BrowserRun | null = null;
  let starting = false;
  let retry: NodeJS.Timeout | undefined;
  let failures = 0;
  let browserPath: string | null = null;

  function update(patch: Partial<WhatsAppInfo>) {
    state = { ...state, ...patch };
    changed();
  }

  async function stop(timeout = operationLimit) {
    clearTimeout(retry);
    const old = run;
    run = null;
    if (!old) return;
    old.controller.abort();
    const limit = Math.min(timeout, operationLimit);
    await bounded(old.client.destroy(), Math.floor(limit / 2), 'WhatsApp shutdown timed out.').catch(() => {});
    old.browser?.kill();
    void old.auth.destroy().catch(() => {});
    if (old.browser) await bounded(old.browser.hasClosed(), Math.ceil(limit / 2), 'Browser shutdown timed out.').catch(() => {});
  }

  async function start(path: string | null) {
    browserPath = path;
    if (options.disabled || run || starting) return;
    if (!path) {
      update({ status: 'needs_browser', qr: null, me: null,
        error: 'No browser is loaded. Stand-In needs Chrome, Edge or Chromium: select Detect browser or Download Chrome.' });
      return;
    }
    starting = true;
    const controller = new AbortController();
    try {
      const auth = session.kind === 'postgres' && remoteStore
        ? new WhatsApp.RemoteAuth({
          clientId, dataPath: session.dataPath, backupSyncIntervalMs: 15 * 60_000,
          store: {
            ...remoteStore,
            async save(value) {
              controller.signal.throwIfAborted();
              await remoteStore.save(value);
            },
          },
        })
        : new WhatsApp.LocalAuth({ clientId, dataPath: session.dataPath });
      if (auth instanceof WhatsApp.RemoteAuth && remoteStore) backupRemoteSession(auth, remoteStore, controller.signal, log);
      const client = new WhatsApp.Client({
        authStrategy: auth, authTimeoutMs: 180_000, qrMaxRetries: 10, webVersionCache: { type: 'none' },
        puppeteer: { protocolTimeout: 120_000 },
      }) as Client & { options: ClientOptions };
      const current: BrowserRun = { client, controller, auth };
      run = current;
      const active = () => run === current && !controller.signal.aborted;
      const prepare = auth.beforeBrowserInitialized.bind(auth);
      auth.beforeBrowserInitialized = async () => {
        if (current.browser) return;
        await prepare();
        controller.signal.throwIfAborted();
        const profile = join(session.dataPath, (session.kind === 'postgres' && remoteStore ? 'RemoteAuth-' : 'session-') + clientId);
        current.browser = launch({
          executablePath: path, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
          args: ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
            '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage',
            ...(options.noSandbox ? ['--no-sandbox'] : [])],
        });
        const endpoint = await current.browser.waitForLineOutput(CDP_WEBSOCKET_ENDPOINT_REGEX, 20_000);
        controller.signal.throwIfAborted();
        client.options.puppeteer = { ...client.options.puppeteer, browserWSEndpoint: endpoint };
      };

      const ids = new Set<string>();
      const numbers = new Map<string, string>();
      let qrVersion = 0;
      client.on('qr', (code: string) => {
        const version = ++qrVersion;
        void QRCode.toDataURL(code, { width: 280, margin: 2 }).then(qr => {
          if (active() && version === qrVersion) update({ status: 'qr', qr, error: null });
        }).catch(() => {
          if (active()) update({ status: 'error', error: 'Could not render the WhatsApp QR code.' });
        });
      });
      client.on('authenticated', () => {
        qrVersion++;
        if (active()) update({ status: 'authenticated', qr: null, error: null });
      });
      client.on('ready', () => {
        qrVersion++;
        if (!active()) return;
        failures = 0;
        const { wid, pushname } = client.info;
        ids.add(wid._serialized);
        update({ status: 'ready', qr: null, me: { number: wid.user, name: pushname || '' }, error: null });
        log.add('system', { text: 'WhatsApp is connected.' });
        void client.getContactLidAndPhone([wid._serialized]).then(([identity]) => {
          if (identity?.lid) ids.add(identity.lid);
          if (identity?.pn) ids.add(identity.pn);
        }).catch(() => {});
      });
      client.on('auth_failure', () => {
        qrVersion++;
        if (active()) update({ status: 'auth_failure', qr: null, me: null, error: 'WhatsApp authentication failed. Retry or relink the session.' });
      });
      client.on('disconnected', reason => {
        qrVersion++;
        if (!active() || state.status === 'logging_out') return;
        update({ status: 'disconnected', qr: null, me: null, error: String(reason) });
        if (reason === 'LOGOUT') return;
        clearTimeout(retry);
        retry = setTimeout(() => { if (active()) void restart(browserPath).catch(() => {}); }, 5000);
        retry.unref();
      });

      function dispatch(msg: Message, self: boolean) {
        if (!active() || state.status !== 'ready' || msg.isStatus || !msg.body?.trim() ||
            msg.body.includes(BOT_MARKER) || msg.type !== 'chat') return;
        const chatId = self ? msg.to : msg.from;
        if (!/@(?:c\.us|lid|g\.us)$/.test(chatId)) return;
        const sender = msg.author || msg.from;
        const group = chatId.endsWith('@g.us');
        void (async () => {
          const chat = await msg.getChat();
          if (self && !ids.has(chatId) && !(await client.getContactById(chatId)).isMe) return;
          let number = sender.endsWith('@c.us') ? sender.split('@')[0] ?? '' : numbers.get(sender) ?? '';
          if (!number && !self) {
            const [identity] = await client.getContactLidAndPhone([sender]).catch(() => []);
            number = identity?.pn?.split('@')[0] ?? '';
            if (number) {
              if (numbers.size >= 1000) numbers.clear();
              numbers.set(sender, number);
            }
          }
          const contact = self ? null : await msg.getContact().catch(() => null);
          number ||= self ? state.me?.number ?? '' : contact?.id?.server === 'c.us' ? contact.number : '';
          const name = self ? 'Self chat' : contact?.name || contact?.pushname || number || sender;
          const mentions = (msg.mentionedIds ?? []).map(id => typeof id === 'string' ? id : (id as { _serialized?: string })._serialized ?? '');
          if (!active()) return;
          await options.onMessage({
            signal: controller.signal,
            message: { id: msg.id._serialized, chatId, number, group, self, name, text: msg.body.slice(0, 4000),
              context: self ? 'The owner is testing in their self chat.' : group ? name + ' in the group ' + chat.name : name,
              mentioned: mentions.some(id => ids.has(id)) },
            async send(text) {
              controller.signal.throwIfAborted();
              await bounded(msg.reply(text + (self ? BOT_MARKER : '')), 15_000, 'WhatsApp reply timed out.');
            },
            async typing() { await chat.sendStateTyping(); },
            async clearTyping() { await chat.clearState(); },
          });
        })().catch(() => { if (active()) log.add('error', { text: 'A WhatsApp message could not be processed.' }); });
      }

      client.on('message', msg => { if (!msg.fromMe) dispatch(msg, false); });
      client.on('message_create', msg => { if (msg.fromMe && msg.to && !msg.to.endsWith('@g.us')) dispatch(msg, true); });
      update({ status: 'starting', qr: null, me: null, error: null });
      void bounded(client.initialize(), startupLimit, 'WhatsApp startup timed out.').catch(async (error: unknown) => {
        if (!active()) return;
        await stop();
        if (!run && ['starting', 'qr', 'authenticated'].includes(state.status)) {
          const delay = retryDelays[failures];
          failures++;
          const reason = startupFailure(error);
          log.add('error', { text: 'WhatsApp could not start: ' + reason });
          update({ status: 'error', qr: null, error: reason + (delay ? ' Retrying in ' + delay / 1000 + ' seconds.' : ' Select Connect again to retry.') });
          if (delay) {
            clearTimeout(retry);
            retry = setTimeout(() => {
              if (run || state.status !== 'error') return;
              void (options.findBrowser ? options.findBrowser().catch(() => browserPath) : Promise.resolve(browserPath))
                .then(found => restart(found)).catch(() => {});
            }, delay);
            retry.unref();
          }
        }
      });
    } catch (error) {
      if (run?.controller === controller) await stop();
      const reason = startupFailure(error);
      log.add('error', { text: 'WhatsApp could not start: ' + reason });
      update({ status: 'error', error: reason });
    } finally {
      starting = false;
    }
  }

  async function restart(path: string | null) {
    if (options.disabled || state.busy) return;
    update({ busy: true, status: 'stopped', qr: null, me: null });
    try {
      await stop();
      await start(path);
    } finally {
      update({ busy: false });
    }
  }

  return {
    info: () => state,
    start,
    restart,
    async shutdown(timeout?: number) {
      update({ status: options.disabled ? 'disabled' : 'stopped', qr: null, me: null });
      await stop(timeout);
    },
    async logout(path: string | null) {
      if (options.disabled || state.busy) return;
      const client = run?.client;
      const hadAccount = state.me !== null;
      update({ status: 'logging_out', busy: true, qr: null, me: null, error: null });
      try {
        if (client && hadAccount) await bounded(client.logout(), operationLimit, 'WhatsApp logout timed out.').catch(() => {});
        await stop();
        const remote = session.kind === 'postgres' && remoteStore;
        const profile = (remote ? 'RemoteAuth-' : 'session-') + clientId;
        if (remote) await bounded(remote.delete({ session: profile }), operationLimit, 'Could not remove the saved session.');
        await bounded(rm(join(session.dataPath, profile), { recursive: true, force: true, maxRetries: 2 }),
          operationLimit, 'Could not clear the browser profile.');
        await start(path);
      } catch (err) {
        update({ status: 'error', error: err instanceof Error ? err.message : 'Could not log out.' });
        throw err;
      } finally {
        update({ busy: false });
      }
    },
    async listGroups(): Promise<GroupEntry[]> {
      if (!run || state.status !== 'ready') throw new Error('Connect WhatsApp to list groups.');
      const chats = await bounded(run.client.getChats(), operationLimit, 'Could not load WhatsApp groups.');
      return chats.filter(chat => chat.isGroup).map(chat => ({ id: chat.id._serialized, name: chat.name }))
        .toSorted((a, b) => a.name.localeCompare(b.name));
    },
    async sendDraft(chatId: string, text: string) {
      if (!run || state.status !== 'ready') throw new Error('Connect WhatsApp before sending this draft.');
      const current = run;
      const self = chatId.split('@')[0] === state.me?.number ||
        await bounded(current.client.getContactById(chatId), operationLimit, 'Contact lookup timed out.').then(contact => contact.isMe, () => false);
      if (run !== current || state.status !== 'ready') throw new Error('WhatsApp disconnected before sending the draft.');
      await bounded(current.client.sendMessage(chatId, text + (self ? BOT_MARKER : '')), 15_000, 'WhatsApp send timed out.');
    },
  };
}

export const waitForReply = (seconds: number, signal: AbortSignal) => sleep(seconds * 1000, undefined, { signal });
