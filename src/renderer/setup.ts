import type { AppState } from '../shared/types.ts';

export type SetupStepId = 'notice' | 'provider' | 'whatsapp' | 'rules' | 'enable';

export interface SetupStep {
  id: SetupStepId;
  title: string;
  detail: string;
  done: boolean;
}

const keyless = new Set(['ollama', 'lmstudio']);

/** One plain sentence describing who currently gets replies. */
export function replySummary(settings: AppState['settings']) {
  const people = settings.replyMode === 'allowlist'
    ? 'Only ' + settings.allowedNumbers.length + ' allowed ' + (settings.allowedNumbers.length === 1 ? 'number' : 'numbers')
    : 'Everyone' + (settings.blockedNumbers.length ? ' except ' + settings.blockedNumbers.length + ' blocked' : '');
  const groups = { off: 'no groups', selected: settings.allowedGroups.length + ' selected groups', all: 'all groups' }[settings.groupMode];
  const delivery = settings.sendMode === 'draft' ? 'replies wait in Drafts' : 'replies are sent automatically';
  return people + ', ' + groups + ', ' + delivery + '.';
}

/** The first-run checklist, in the order a new user should do it. */
export function setupSteps(state: AppState): SetupStep[] {
  const { settings, models, whatsapp, browser } = state;
  const provider = settings.providers.find(item => item.id === settings.activeProviderId);
  const hasKey = Boolean(provider && (keyless.has(provider.kind) || state.providerKeys.includes(provider.id)));
  const linkDetail = whatsapp.status === 'ready'
    ? 'Linked as ' + (whatsapp.me?.name || 'your account') + (whatsapp.me ? ' (+' + whatsapp.me.number + ')' : '') + '.'
    : !browser.path ? 'Stand-In needs Chrome, Edge or Chromium first. Find or download one below.'
      : whatsapp.qr ? 'Scan the QR code below with WhatsApp on your phone.' : 'Connect, then scan the QR code with your phone.';
  return [
    { id: 'notice', title: 'Accept the notice', done: settings.disclaimerAccepted,
      detail: 'Stand-In is unofficial, and automating a personal account can get the number banned.' },
    { id: 'provider', title: 'Connect an AI provider', done: hasKey && models.active.length > 0,
      detail: hasKey && models.active.length ? provider?.name + ' with ' + models.active.length + ' ' + (models.active.length === 1 ? 'model' : 'models') + '.'
        : hasKey ? 'Fetch models and pick at least one.' : 'Add an API key, or pick Ollama or LM Studio.' },
    { id: 'whatsapp', title: 'Link WhatsApp', done: whatsapp.status === 'ready', detail: linkDetail },
    { id: 'rules', title: 'Check who gets replies', done: true, detail: replySummary(settings) },
    { id: 'enable', title: 'Turn on replies', done: settings.enabled,
      detail: settings.enabled ? 'Replies are on.' : 'Use the switch under Replies when you are ready.' },
  ];
}
