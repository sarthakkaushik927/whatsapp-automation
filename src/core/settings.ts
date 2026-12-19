import type { ChatOverride, NumberEntry, ProviderConfig, Settings } from '../shared/types.ts';

export const providerPresets: Pick<ProviderConfig, 'kind' | 'name' | 'baseUrl'>[] = [
  { kind: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { kind: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { kind: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { kind: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1' },
  { kind: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1' },
  { kind: 'custom', name: 'Custom', baseUrl: 'https://' },
];

export const defaults: Settings = {
  enabled: false, selfChat: false, replyMode: 'everyone', allowedNumbers: [], blockedNumbers: [],
  groupMode: 'off', groupTrigger: 'mention', allowedGroups: [], sendMode: 'draft',
  quietHours: { enabled: false, start: '22:00', end: '07:00', action: 'skip' },
  delay: { minSeconds: 0, maxSeconds: 0, typing: false },
  activePersonaId: 'assistant', overrides: [],
  providers: providerPresets.filter(p => p.kind !== 'custom').map(p => ({ ...p, id: p.kind, models: [] })),
  activeProviderId: 'groq', historyLength: 10, temperature: 0.7, maxTokens: 500,
  launchOnLogin: false, closeToTray: false, autoUpdate: true, fallbackModels: true, disclaimerAccepted: false,
};

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function string(value: unknown, max = 100): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export const validId = (id: string) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);
const groupId = (id: string) => /^[\d-]+@g\.us$/.test(id);
const time = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;

function choice<T>(value: unknown, values: readonly T[], fallback: T): T {
  return values.includes(value as T) ? value as T : fallback;
}

function amount(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function items<T>(value: unknown, clean: (entry: unknown) => T | null, key: (entry: T) => string, limit: number): T[] {
  const result = new Map<string, T>();
  for (const entry of Array.isArray(value) ? value.slice(0, limit * 2) : []) {
    const item = clean(entry);
    if (item) result.set(key(item), item);
    if (result.size >= limit) break;
  }
  return [...result.values()];
}

export function lines(value: unknown, max = 30, length = 200): string[] {
  return items(value, entry => string(entry, length) || null, entry => entry, max);
}

function numberEntry(value: unknown): NumberEntry | null {
  const entry = object(value);
  const number = string(typeof value === 'string' ? value : entry.number).replace(/\D/g, '');
  return /^\d{7,15}$/.test(number) ? { number, label: string(entry.label) } : null;
}

export function cleanOverride(value: unknown): ChatOverride | null {
  const entry = object(value);
  const id = string(entry.id);
  const kind = entry.kind === 'group' ? 'group' : 'contact';
  if (kind === 'group' ? !groupId(id) : !/^\d{7,15}$/.test(id)) return null;
  return {
    id, kind, label: string(entry.label), personaId: string(entry.personaId) || undefined,
    reply: typeof entry.reply === 'boolean' ? entry.reply : undefined,
    sendMode: choice(entry.sendMode, ['auto', 'draft'], undefined),
    extraRules: string(entry.extraRules, 3000) || undefined,
  };
}

function provider(value: unknown): ProviderConfig | null {
  const entry = object(value);
  const id = string(entry.id);
  const kind = choice(entry.kind, providerPresets.map(p => p.kind), 'custom');
  const preset = providerPresets.find(p => p.kind === kind);
  if (!validId(id)) return null;
  try {
    const url = new URL(string(entry.baseUrl, 2048) || preset?.baseUrl || '');
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    return { id, kind, name: string(entry.name) || preset?.name || id,
      baseUrl: url.href.replace(/\/$/, ''), models: lines(entry.models) };
  } catch {
    return null;
  }
}

export function sanitize(value: unknown, base = defaults): Settings {
  const p = object(value);
  const quiet = object(p.quietHours);
  const delay = object(p.delay);
  const min = amount(delay.minSeconds, 0, 120, base.delay.minSeconds);
  let providers = Array.isArray(p.providers) ? items(p.providers, provider, ent => ent.id, 20) : base.providers;
  if (!p.providers && Array.isArray(p.models)) {
    providers = providers.map(ent => ent.id === 'groq' ? { ...ent, models: lines(p.models) } : ent);
  }
  const selected = p.activeProviderId ?? base.activeProviderId;
  return {
    enabled: flag(p.enabled, base.enabled), selfChat: flag(p.selfChat, base.selfChat),
    replyMode: choice(p.replyMode, ['everyone', 'allowlist', 'blocklist'], base.replyMode),
    allowedNumbers: Array.isArray(p.allowedNumbers) ? items(p.allowedNumbers, numberEntry, ent => ent.number, 500) : base.allowedNumbers,
    blockedNumbers: Array.isArray(p.blockedNumbers) ? items(p.blockedNumbers, numberEntry, ent => ent.number, 500) : base.blockedNumbers,
    groupMode: choice(p.groupMode, ['off', 'selected', 'all'], base.groupMode),
    groupTrigger: choice(p.groupTrigger, ['mention', 'all'], base.groupTrigger),
    allowedGroups: Array.isArray(p.allowedGroups) ? items(p.allowedGroups, group => {
      const entry = object(group);
      const id = string(entry.id);
      return groupId(id) ? { id, name: string(entry.name) || id } : null;
    }, ent => ent.id, 200) : base.allowedGroups,
    sendMode: choice(p.sendMode, ['auto', 'draft'], base.sendMode),
    quietHours: { enabled: flag(quiet.enabled, base.quietHours.enabled),
      start: time(quiet.start, base.quietHours.start), end: time(quiet.end, base.quietHours.end),
      action: choice(quiet.action, ['skip', 'draft'], base.quietHours.action) },
    delay: { minSeconds: min, maxSeconds: Math.max(min, amount(delay.maxSeconds, 0, 120, base.delay.maxSeconds)),
      typing: flag(delay.typing, base.delay.typing) },
    activePersonaId: validId(string(p.activePersonaId)) ? string(p.activePersonaId) : base.activePersonaId,
    overrides: Array.isArray(p.overrides) ? items(p.overrides, cleanOverride, ent => ent.id, 500) : base.overrides,
    providers, activeProviderId: providers.some(ent => ent.id === selected) ? String(selected) : providers[0]?.id ?? '',
    historyLength: Math.round(amount(p.historyLength, 0, 50, base.historyLength)),
    temperature: amount(p.temperature, 0, 2, base.temperature),
    maxTokens: Math.round(amount(p.maxTokens, 50, 2000, base.maxTokens)),
    launchOnLogin: flag(p.launchOnLogin, base.launchOnLogin), closeToTray: flag(p.closeToTray, base.closeToTray),
    autoUpdate: flag(p.autoUpdate, base.autoUpdate),
    fallbackModels: flag(p.fallbackModels, base.fallbackModels),
    disclaimerAccepted: flag(p.disclaimerAccepted, base.disclaimerAccepted),
  };
}
