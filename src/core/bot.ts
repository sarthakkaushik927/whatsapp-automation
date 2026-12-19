import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { StandInApi } from '../shared/api.ts';
import type { ActivityItem, Draft, Settings } from '../shared/types.ts';
import { createAi } from './ai.ts';
import { cleanPersona, personasAt } from './personas.ts';
import type { Bot, BotOptions } from './ports.ts';
import { findNumber, replyDecision } from './rules.ts';
import { cleanOverride, defaults, object, sanitize, string } from './settings.ts';
import { bounded, createWhatsApp, waitForReply } from './whatsapp.ts';

export async function createBot(opts: BotOptions): Promise<Bot> {
  const events = new EventEmitter();
  const change = () => events.emit('change');
  const personas = personasAt(opts.personas);
  const ai = createAi(change);
  const started = Date.now();
  const recent: ActivityItem[] = [];
  const stats = { replies: 0, skipped: 0, errors: 0 };
  const seen = new Set<string>();
  const queues = new Map<string, Promise<void>>();
  const draftTargets = new Map<string, { send(text: string): Promise<void>; signal: AbortSignal }>();
  const log = {
    add(type: ActivityItem['type'], data: Omit<ActivityItem, 't' | 'type'> = {}) {
      if (type === 'reply') stats.replies++;
      if (type === 'skip') stats.skipped++;
      if (type === 'error') stats.errors++;
      recent.unshift({ ...data, type, t: Date.now() });
      recent.splice(100);
      change();
    },
  };
  const storedSettings = object(await opts.store.read('settings'));
  let settings = sanitize(storedSettings, sanitize(opts.settingsDefaults, defaults));
  let drafts = await opts.store.read<Draft[]>('drafts') ?? [];
  let mutation = Promise.resolve();
  let closed = false;
  let browserPath: string | null = null;

  function serialize<T>(task: () => Promise<T>) {
    const result = mutation.then(() => {
      if (closed) throw new Error('Stand-In is shutting down.');
      return task();
    });
    mutation = result.then(() => undefined, () => undefined);
    return result;
  }

  async function configureAi() {
    const ids = (await opts.secrets.list()).filter(id => settings.providers.some(provider => provider.id === id));
    const values = await Promise.all(ids.map(async id => {
      try { return [id, await opts.secrets.get(id)] as const; }
      catch { return [id, null] as const; }
    }));
    ai.configure(settings, Object.fromEntries(values.filter((pair): pair is readonly [string, string] => !!pair[1])));
  }

  async function saveSettings(patch: Partial<Settings>) {
    const previous = settings;
    const next = sanitize(patch, settings);
    if (Array.isArray(patch.providers) && next.providers.length !== patch.providers.length) {
      throw new Error('Each provider needs a unique ID and a valid endpoint. Use HTTPS for remote providers.');
    }
    if (Array.isArray(patch.providers)) {
      const keys = await opts.secrets.list();
      if (next.providers.some(provider => {
        const old = previous.providers.find(item => item.id === provider.id);
        return keys.includes(provider.id) && old?.baseUrl !== provider.baseUrl;
      })) throw new Error('Remove the saved API key before changing its provider endpoint.');
    }
    await opts.store.write('settings', next);
    settings = next;
    await configureAi();
    if (!previous.disclaimerAccepted && next.disclaimerAccepted) await wa.start(browserPath);
    if (previous.disclaimerAccepted && !next.disclaimerAccepted) await wa.shutdown();
    change();
    return settings;
  }

  async function saveDrafts(next: Draft[]) {
    await opts.store.write('drafts', next);
    drafts = next;
    change();
  }

  const wa = createWhatsApp({
    session: opts.session, disabled: Boolean(opts.disableWhatsApp), remoteStore: opts.remoteStore,
    noSandbox: opts.noSandbox, changed: change, log,
    findBrowser: async () => (browserPath = await opts.browser.detect()),
    onMessage({ message, signal, send, typing, clearTyping }) {
      if (closed || seen.has(message.id) || !settings.enabled) return Promise.resolve();
      if (seen.size > 1000) seen.clear();
      seen.add(message.id);
      if (!replyDecision(settings, message)) {
        stats.skipped++;
        change();
        return Promise.resolve();
      }
      const previous = queues.get(message.chatId) ?? Promise.resolve();
      const work = previous.then(async () => {
        if (closed || signal.aborted) return;
        const decision = replyDecision(settings, message);
        if (!decision) return;
        const label = findNumber(message.number, settings.allowedNumbers)?.label || message.name;
        const result = await ai.reply({ chatId: message.chatId, text: message.text,
          persona: personas.get(decision.personaId), chatContext: message.context,
          extraRules: decision.extraRules, audience: message.self ? 'self' : 'contact' });
        if (closed || signal.aborted) return;
        const seconds = settings.delay.minSeconds + Math.random() * (settings.delay.maxSeconds - settings.delay.minSeconds);
        if (decision.mode === 'auto' && seconds > 0) {
          const showTyping = settings.delay.typing;
          if (showTyping) await bounded(typing(), 2000, 'Typing state timed out.').catch(() => {});
          try { await waitForReply(seconds, signal); }
          finally { if (showTyping && !signal.aborted) await bounded(clearTyping(), 2000, 'Typing state timed out.').catch(() => {}); }
        }
        if (closed || signal.aborted) return;
        const final = replyDecision(settings, message);
        if (!final) {
          log.add('skip', { name: label, text: 'Reply rules changed before sending.' });
          return;
        }
        const activity = { name: label, from: message.number, text: message.text, reply: result.text, model: result.model };
        if (decision.mode === 'draft' || final.mode === 'draft') {
          await serialize(async () => {
            if (signal.aborted || !replyDecision(settings, message)) return;
            const account = wa.info().me?.number;
            if (!account) return;
            const draft = { id: randomUUID(), account, chatId: message.chatId, name: label, incoming: message.text,
              reply: result.text, model: result.model, createdAt: Date.now() };
            if (drafts.length >= 200) {
              log.add('skip', { name: label, text: 'The draft queue is full.' });
              return;
            }
            await saveDrafts([draft, ...drafts]);
            draftTargets.set(draft.id, { send, signal });
            log.add('draft', activity);
          });
        } else {
          await send(result.text);
          log.add('reply', activity);
        }
      }).catch(() => {
        if (!closed && !signal.aborted) log.add('error', { name: message.name, text: 'A reply could not be completed.' });
      }).finally(() => {
        if (queues.get(message.chatId) === work) queues.delete(message.chatId);
      });
      queues.set(message.chatId, work);
      return work;
    },
  });

  const unsubscribe = opts.browser.onChange(change);
  const api: StandInApi = {
    async getState() {
      return { app: opts.appInfo, whatsapp: wa.info(), browser: opts.browser.info(), settings, personas: personas.list(),
        providerKeys: await opts.secrets.list(), models: ai.modelInfo(), stats: { ...stats, chatsInMemory: ai.memorySize(),
          uptimeSec: Math.floor((Date.now() - started) / 1000) }, activity: recent, drafts };
    },
    updateSettings: patch => serialize(() => saveSettings(patch)),
    setProviderKey: (id, key) => serialize(async () => {
      if (!settings.providers.some(p => p.id === id)) throw new Error('Choose a configured provider.');
      if (key !== null && typeof key !== 'string') throw new Error('Enter a valid API key.');
      const normalized = key?.trim() ?? '';
      if (normalized.length > 4096) throw new Error('The API key is too long.');
      await opts.secrets.set(id, normalized || null);
      await configureAi();
      change();
    }),
    savePersona: persona => serialize(async () => {
      const result = await personas.save(persona);
      change();
      return result;
    }),
    deletePersona: id => serialize(async () => {
      const result = await personas.delete(id);
      if (settings.activePersonaId === id) await saveSettings({ activePersonaId: personas.get('').id });
      change();
      return result;
    }),
    saveOverride: raw => serialize(async () => {
      const override = cleanOverride(raw);
      if (!override) throw new Error('Enter a valid phone number or group ID.');
      return saveSettings({ overrides: [...settings.overrides.filter(item => item.id !== override.id), override] });
    }),
    deleteOverride: id => serialize(() => saveSettings({ overrides: settings.overrides.filter(item => item.id !== id) })),
    listGroups: wa.listGroups,
    restartWhatsApp: () => serialize(async () => {
      if (!settings.disclaimerAccepted) throw new Error('Accept the WhatsApp notice before connecting.');
      await wa.restart(browserPath);
    }),
    logoutWhatsApp: () => serialize(async () => {
      await saveDrafts([]);
      draftTargets.clear();
      ai.clearMemory();
      seen.clear();
      await wa.logout(settings.disclaimerAccepted ? browserPath : null);
    }),
    async clearMemory() { ai.clearMemory(); change(); },
    refreshModels: ai.refreshModels,
    async testReply(input) {
      const value = object(input);
      const text = string(value.text, 4000);
      if (!text) throw new Error('Enter a message to test.');
      const selected = personas.get(string(value.personaId) || settings.activePersonaId);
      const persona = value.personaDraft ? cleanPersona({ ...object(value.personaDraft), name: string(object(value.personaDraft).name) || selected.name }, 'local') : selected;
      const result = await ai.reply({ text, chatId: null, chatContext: string(value.context, 300), persona, audience: 'contact' });
      return { reply: result.text, model: result.model };
    },
    suggestPersonaEdit: ai.suggestPersonaEdit,
    approveDraft: (id, text) => serialize(async () => {
      const draft = drafts.find(item => item.id === id);
      if (!draft) throw new Error('This draft is no longer pending.');
      if (!wa.info().me || wa.info().me?.number !== draft.account) {
        throw new Error('Connect the WhatsApp account that received this message to send the draft.');
      }
      const reply = typeof text === 'string' ? string(text, 4000) : draft.reply;
      if (!reply) throw new Error('Enter a reply before sending.');
      if (draft.model === 'disclosure' && reply !== draft.reply) throw new Error('The AI disclosure cannot be edited.');
      const target = draftTargets.get(id);
      await saveDrafts(drafts.filter(item => item.id !== id));
      draftTargets.delete(id);
      try {
        if (target && !target.signal.aborted) await target.send(reply);
        else await wa.sendDraft(draft.chatId, reply);
      } catch (error) {
        await saveDrafts([draft, ...drafts]);
        throw error;
      }
      log.add('reply', { name: draft.name, text: draft.incoming, reply, model: draft.model });
    }),
    discardDraft: id => serialize(async () => {
      await saveDrafts(drafts.filter(item => item.id !== id));
      draftTargets.delete(id);
    }),
    async detectBrowser() {
      browserPath = await opts.browser.detect();
      if (settings.disclaimerAccepted && !closed) await wa.start(browserPath);
    },
    async downloadBrowser() {
      browserPath = await opts.browser.download();
      if (settings.disclaimerAccepted && !closed) await wa.start(browserPath);
    },
    async checkForUpdates() { throw new Error('Desktop updates are unavailable in server mode.'); },
    async installUpdate() { throw new Error('Desktop updates are unavailable in server mode.'); },
  };

  return {
    api,
    onChange(listener) { events.on('change', listener); return () => { events.off('change', listener); }; },
    async start() {
      await personas.load();
      const oldPrompt = string(storedSettings.systemPrompt, 15000) || string(object(opts.settingsDefaults).systemPrompt, 15000);
      if (oldPrompt && !storedSettings.activePersonaId) {
        const id = 'imported-style';
        if (!personas.list().some(persona => persona.id === id)) {
          await personas.save({ ...personas.get('assistant'), id, name: 'Imported reply style', voice: 'as-owner', about: oldPrompt, source: 'local' });
        }
        settings = { ...settings, activePersonaId: id };
        await opts.store.write('settings', settings);
      }
      await configureAi();
      browserPath = await opts.browser.detect();
      if (settings.disclaimerAccepted) await wa.start(browserPath);
      change();
      void ai.refreshModels().catch(() => {});
    },
    async shutdown(timeoutMs = 8000) {
      if (closed) return;
      closed = true;
      unsubscribe();
      await wa.shutdown(timeoutMs).catch(() => {});
    },
  };
}
