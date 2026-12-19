import type { NumberEntry, SendMode, Settings } from '../shared/types.ts';

export const BOT_MARKER = '\u2063\u2063\u2063';

export interface Incoming {
  id: string;
  chatId: string;
  number: string;
  name: string;
  context: string;
  text: string;
  group: boolean;
  self: boolean;
  mentioned: boolean;
}

export function findNumber(number: string, entries: NumberEntry[]) {
  return entries.find(entry => number === entry.number || (entry.number.length >= 7 && number.endsWith(entry.number)));
}

export function replyDecision(settings: Settings, message: Incoming, now = new Date()):
  { mode: SendMode; personaId: string; extraRules?: string } | null {
  if (!settings.enabled || !settings.disclaimerAccepted || !message.text.trim() ||
      message.text.includes(BOT_MARKER) || (message.self && !settings.selfChat)) return null;

  const override = settings.overrides.find(entry => entry.kind === (message.group ? 'group' : 'contact') &&
    (message.group ? entry.id === message.chatId : Boolean(findNumber(message.number, [{ number: entry.id, label: '' }]))));
  if (override?.reply === false || (!override?.reply && findNumber(message.number, settings.blockedNumbers))) return null;
  if (!override?.reply && !message.self) {
    if (message.group && (settings.groupMode === 'off' ||
        (settings.groupMode === 'selected' && !settings.allowedGroups.some(group => group.id === message.chatId)) ||
        (settings.groupTrigger === 'mention' && !message.mentioned))) return null;
    if (!message.group && settings.replyMode === 'allowlist' && !findNumber(message.number, settings.allowedNumbers)) return null;
  }

  const { quietHours } = settings;
  const wallTime = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
  const { start, end } = quietHours;
  const quiet = quietHours.enabled && (start < end ? wallTime >= start && wallTime < end : wallTime >= start || wallTime < end);
  if (quiet && quietHours.action === 'skip') return null;
  return {
    mode: quiet ? 'draft' : override?.sendMode ?? settings.sendMode,
    personaId: override?.personaId ?? settings.activePersonaId,
    extraRules: override?.extraRules,
  };
}
