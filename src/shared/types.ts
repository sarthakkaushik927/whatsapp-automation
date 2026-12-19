// Shared data shapes used by the bot core, Electron main, server mode and the renderer.
// Keep this file free of Node or DOM imports: it is bundled into every target.

export type ReplyMode = 'everyone' | 'allowlist' | 'blocklist';
export type GroupMode = 'off' | 'selected' | 'all';
export type GroupTrigger = 'mention' | 'all';
/** auto: send replies. draft: queue the reply and wait for the owner to approve it. */
export type SendMode = 'auto' | 'draft';

export interface NumberEntry {
  /** Digits only, with country code where known, e.g. "919876543210". */
  number: string;
  label: string;
}

export interface GroupEntry {
  /** WhatsApp group id, ends with "@g.us". */
  id: string;
  name: string;
}

/** Times are local wall-clock "HH:MM". A window may cross midnight (22:00 to 07:00). */
export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
  /** What to do with messages during quiet hours. */
  action: 'skip' | 'draft';
}

export interface ReplyDelay {
  /** Random wait before replying, in seconds. 0/0 replies at once. */
  minSeconds: number;
  maxSeconds: number;
  /** Show "typing…" while waiting. */
  typing: boolean;
}

/** Per-contact or per-group settings that win over the global ones. */
export interface ChatOverride {
  /** Phone digits for a contact, or a group id ending in "@g.us". */
  id: string;
  kind: 'contact' | 'group';
  label: string;
  /** Persona to use for this chat. Empty: the active persona. */
  personaId?: string;
  /** false: never reply in this chat. true: always reply (bypasses allowlist/group selection). Unset: follow global rules. */
  reply?: boolean;
  sendMode?: SendMode;
  /** Extra instructions appended for this chat only. */
  extraRules?: string;
}

export type ProviderKind = 'groq' | 'openai' | 'openrouter' | 'ollama' | 'lmstudio' | 'custom';

/** An OpenAI-compatible endpoint. API keys are never part of this object; see SecretStore. */
export interface ProviderConfig {
  id: string;
  kind: ProviderKind;
  name: string;
  baseUrl: string;
  /** Models chosen for rotation. Empty: all discovered chat models, shuffled. */
  models: string[];
}

export interface Settings {
  enabled: boolean;
  selfChat: boolean;
  replyMode: ReplyMode;
  allowedNumbers: NumberEntry[];
  blockedNumbers: NumberEntry[];
  groupMode: GroupMode;
  groupTrigger: GroupTrigger;
  allowedGroups: GroupEntry[];
  sendMode: SendMode;
  quietHours: QuietHours;
  delay: ReplyDelay;
  activePersonaId: string;
  overrides: ChatOverride[];
  providers: ProviderConfig[];
  activeProviderId: string;
  historyLength: number;
  temperature: number;
  maxTokens: number;
  /** Desktop only. */
  launchOnLogin: boolean;
  /** Desktop only: closing the window hides it to the tray instead of quitting. */
  closeToTray: boolean;
  autoUpdate: boolean;
  /** When every selected model is rate-limited or failing, try the provider's other chat models. */
  fallbackModels: boolean;
  /** The user accepted the "unofficial, may get your account banned" notice. */
  disclaimerAccepted: boolean;
}

export type ReplyLength = 'short' | 'medium' | 'long';
export type EmojiUse = 'none' | 'rare' | 'normal';

export interface PersonaExample {
  them: string;
  you: string;
}

export interface Persona {
  id: string;
  name: string;
  description: string;
  /**
   * as-owner: the bot writes as the account owner (ownerName).
   * assistant: the bot writes as the owner's assistant and says so.
   */
  voice: 'as-owner' | 'assistant';
  /** Name of the person the bot replies for, e.g. "Alex". Empty: "the account owner". */
  ownerName: string;
  /** Free-form background: who the owner is, what they do. */
  about: string;
  /** Additional instructions for the agent, applied before the fixed AI disclosure rule. */
  instructions?: string;
  styleRules: string[];
  examples: PersonaExample[];
  /** "match" replies in the sender's language; otherwise a language name such as "English". */
  language: string;
  replyLength: ReplyLength;
  emoji: EmojiUse;
  /** Used when every model fails or refuses. Never used to answer "are you an AI?". */
  fallbackLines: string[];
  /** builtin: shipped in personas/. local: personas/local or userData (not in Git). */
  source: 'builtin' | 'local';
}

export type WhatsAppStatus =
  | 'disabled'
  | 'needs_browser'
  | 'starting'
  | 'qr'
  | 'authenticated'
  | 'ready'
  | 'disconnected'
  | 'auth_failure'
  | 'logging_out'
  | 'stopped'
  | 'error';

export interface WhatsAppInfo {
  status: WhatsAppStatus;
  me: { number: string; name: string } | null;
  busy: boolean;
  /** QR code as a PNG data URL while status is "qr". */
  qr: string | null;
  error: string | null;
}

export interface BrowserInfo {
  /** Path in use, or null when none was found. */
  path: string | null;
  source: 'env' | 'installed' | 'downloaded' | null;
  /** 0..1 while downloading, else null. */
  downloadProgress: number | null;
  error: string | null;
}

export type ActivityType = 'reply' | 'skip' | 'error' | 'system' | 'draft';

export interface ActivityItem {
  t: number;
  type: ActivityType;
  from?: string;
  name?: string;
  text?: string;
  reply?: string;
  model?: string;
}

export interface Draft {
  id: string;
  account: string;
  chatId: string;
  name: string;
  incoming: string;
  reply: string;
  model: string;
  createdAt: number;
}

export interface ModelInfo {
  providerId: string;
  available: string[];
  active: string[];
  cooling: string[];
}

export interface Stats {
  replies: number;
  skipped: number;
  errors: number;
  chatsInMemory: number;
  uptimeSec: number;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  mode: 'desktop' | 'server';
}

export interface UpdateInfo {
  status: 'unsupported' | 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error';
  version: string | null;
  progress: number | null;
  message: string | null;
}

/** Everything the dashboard shows, in one snapshot. */
export interface AppState {
  app: AppInfo;
  whatsapp: WhatsAppInfo;
  browser: BrowserInfo;
  settings: Settings;
  personas: Persona[];
  /** Provider ids that have an API key stored. Keys themselves never leave the backend. */
  providerKeys: string[];
  models: ModelInfo;
  stats: Stats;
  activity: ActivityItem[];
  drafts: Draft[];
  update?: UpdateInfo;
}
