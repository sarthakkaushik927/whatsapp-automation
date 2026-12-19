// The one API the dashboard talks to. Electron exposes it through the preload bridge
// (window.standin); server mode exposes the same methods over HTTP (POST /api/rpc/:method).
import type { AppState, ChatOverride, GroupEntry, Persona, Settings } from './types.ts';

export interface TestReplyInput {
  text: string;
  /** Who is sending it, e.g. "a close friend named Sam". */
  context?: string;
  personaId?: string;
  personaDraft?: Persona;
}

export interface PersonaEditTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface PersonaEditInput {
  persona: Persona;
  request: string;
  history: PersonaEditTurn[];
}

export interface PersonaEditResult {
  message: string;
  persona: Persona;
  model: string;
}

export interface StandInApi {
  getState(): Promise<AppState>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  /** null or "" removes the key. */
  setProviderKey(providerId: string, key: string | null): Promise<void>;
  savePersona(persona: Persona): Promise<Persona[]>;
  deletePersona(id: string): Promise<Persona[]>;
  saveOverride(override: ChatOverride): Promise<Settings>;
  deleteOverride(id: string): Promise<Settings>;
  listGroups(): Promise<GroupEntry[]>;
  restartWhatsApp(): Promise<void>;
  logoutWhatsApp(): Promise<void>;
  clearMemory(): Promise<void>;
  refreshModels(): Promise<void>;
  testReply(input: TestReplyInput): Promise<{ reply: string; model: string }>;
  suggestPersonaEdit(input: PersonaEditInput): Promise<PersonaEditResult>;
  approveDraft(id: string, text?: string): Promise<void>;
  discardDraft(id: string): Promise<void>;
  /** Look for Chrome/Edge/Chromium again. */
  detectBrowser(): Promise<void>;
  /** Download Chrome for Testing into app data; progress arrives through state updates. */
  downloadBrowser(): Promise<void>;
  checkForUpdates(): Promise<void>;
  installUpdate(): Promise<void>;
}

/** Method names callable over IPC/HTTP. The backend rejects anything else. */
export const API_METHODS = [
  'getState',
  'updateSettings',
  'setProviderKey',
  'savePersona',
  'deletePersona',
  'saveOverride',
  'deleteOverride',
  'listGroups',
  'restartWhatsApp',
  'logoutWhatsApp',
  'clearMemory',
  'refreshModels',
  'testReply',
  'suggestPersonaEdit',
  'approveDraft',
  'discardDraft',
  'detectBrowser',
  'downloadBrowser',
  'checkForUpdates',
  'installUpdate',
] as const satisfies readonly (keyof StandInApi)[];

export type ApiMethod = (typeof API_METHODS)[number];

/** What the preload bridge adds on top of StandInApi (desktop only). */
export interface StandInBridge extends StandInApi {
  /** Called whenever the backend state changes. Returns an unsubscribe function. */
  onStateChanged(listener: () => void): () => void;
  /** Open an https:// link in the system browser. */
  openExternal(url: string): Promise<void>;
}

export const IPC_RPC = 'standin:rpc';
export const IPC_STATE_CHANGED = 'standin:state-changed';
export const IPC_OPEN_EXTERNAL = 'standin:open-external';

export const PRODUCT_NAME = 'Stand-In';
export const DISCLAIMER =
  'Stand-In is unofficial and is not affiliated with, endorsed by or connected to WhatsApp or Meta. ' +
  'It automates your personal account through WhatsApp Web, which breaks WhatsApp\'s Terms of Service ' +
  'and can get your number temporarily or permanently banned. Use it at your own risk.';
