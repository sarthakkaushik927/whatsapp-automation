// Contracts between the bot core (src/core) and its hosts (Electron main, server mode).
// The core never imports electron or express. pg is only loaded (dynamically) by src/core/stores/postgres*.
// Hosts pass these in.
import type { PersonaEditInput, PersonaEditResult, StandInApi } from '../shared/api.ts';
import type { Store } from 'whatsapp-web.js';
import type {
  ActivityItem,
  ActivityType,
  AppInfo,
  BrowserInfo,
  ModelInfo,
  Persona,
  Settings,
} from '../shared/types.ts';

/** Small JSON documents: settings, user personas, pending drafts. */
export type DocName = 'settings' | 'drafts';

export interface DataStore {
  read<T>(name: DocName): Promise<T | null>;
  /** Must be atomic (write temp file, then rename) or transactional. */
  write(name: DocName, value: unknown): Promise<void>;
}

/** API keys by provider id. Desktop: encrypted with Electron safeStorage. Server: env vars + file. */
export interface SecretStore {
  get(id: string): Promise<string | null>;
  set(id: string, value: string | null): Promise<void>;
  /** Ids that currently have a value. */
  list(): Promise<string[]>;
}

/** Where personas live. Builtins are read-only; user personas are saved to writableDir. */
export interface PersonaPaths {
  builtinDir: string;
  /** Extra read-only folders with local personas, e.g. the repo's personas/local in development. */
  extraDirs: string[];
  writableDir: string;
}

export interface ActivitySink {
  add(type: ActivityType, data?: Omit<ActivityItem, 't' | 'type'>): void;
}

/** WhatsApp session storage. local: LocalAuth on disk. postgres: RemoteAuth chunks in Postgres (server mode). */
export type SessionConfig =
  | { kind: 'local'; dataPath: string }
  | { kind: 'postgres'; dataPath: string; connectionString: string };

export interface BrowserProvider {
  info(): BrowserInfo;
  /** Find a usable browser (env override, then installed Chrome/Edge/Chromium, then a previous download). */
  detect(): Promise<string | null>;
  /** Download Chrome for Testing into the app's data folder, reporting progress through info(). */
  download(): Promise<string>;
  onChange(listener: () => void): () => void;
}

export interface BotOptions {
  appInfo: AppInfo;
  store: DataStore;
  secrets: SecretStore;
  personas: PersonaPaths;
  session: SessionConfig;
  browser: BrowserProvider;
  remoteStore?: Store;
  noSandbox?: boolean;
  /** Defaults applied before stored settings, e.g. from env in server mode. */
  settingsDefaults?: Partial<Settings>;
  /** Do not start WhatsApp (UI testing). */
  disableWhatsApp?: boolean;
}

// ---------- AI engine (src/core/ai) ----------

export interface ReplyRequest {
  /** Per-chat memory key; null for one-off test replies. */
  chatId: string | null;
  text: string;
  persona: Persona;
  /** Facts about this chat: who is writing, group name, saved contact or not. */
  chatContext: string;
  /** Per-chat extra rules from a ChatOverride. */
  extraRules?: string;
  /** contact: speaking to someone else. self: the owner's own "Message yourself" chat. */
  audience: 'contact' | 'self';
}

export interface ReplyResult {
  text: string;
  model: string;
  /** True when the sender sincerely asked if they talk to an AI and the reply discloses it. */
  disclosedAi: boolean;
}

export interface AiEngine {
  reply(req: ReplyRequest): Promise<ReplyResult>;
  suggestPersonaEdit(input: PersonaEditInput): Promise<PersonaEditResult>;
  /** Rebuild providers/model rotation from settings and stored keys. */
  configure(settings: Settings, keys: Record<string, string>): void;
  refreshModels(): Promise<void>;
  modelInfo(): ModelInfo;
  clearMemory(): void;
  memorySize(): number;
}

// ---------- The bot as seen by its host (src/core/bot.ts exports createBot(opts: BotOptions): Promise<Bot>) ----------

export interface Bot {
  api: StandInApi;
  /** Fires (debounced by the host if it likes) whenever getState() would return something new. */
  onChange(listener: () => void): () => void;
  /** Load settings/personas, configure AI, refresh models, start WhatsApp (unless disabled or no browser). */
  start(): Promise<void>;
  /**
   * Stop everything within timeoutMs (default 8000): destroy the WhatsApp client, then kill the Chrome
   * process tree no matter what, clear timers. Never throws; safe to call twice.
   */
  shutdown(timeoutMs?: number): Promise<void>;
}
