import { describe, expect, it } from 'vitest';
import { BOT_MARKER, replyDecision } from '../../src/core/rules.ts';
import type { Incoming } from '../../src/core/rules.ts';
import { defaults, sanitize } from '../../src/core/settings.ts';

const message: Incoming = {
  id: 'msg', chatId: '919876543210@c.us', name: 'Contact', number: '919876543210',
  text: 'Hello', context: '', group: false, self: false, mentioned: false,
};
const settings = { ...defaults, enabled: true, disclaimerAccepted: true };

describe('Reply decisions', () => {
  it('starts with draft delivery and requires acceptance', () => {
    expect(replyDecision(settings, message)?.mode).toBe('draft');
    expect(replyDecision({ ...settings, disclaimerAccepted: false }, message)).toBeNull();
  });

  it('avoids self-reply loops and lets overrides win over allowlists', () => {
    expect(replyDecision({ ...settings, selfChat: true }, { ...message, self: true, text: BOT_MARKER })).toBeNull();
    const next = sanitize({ replyMode: 'allowlist', overrides: [{ id: '9876543210', kind: 'contact', reply: true, sendMode: 'auto' }] }, settings);
    expect(replyDecision(next, message)?.mode).toBe('auto');
  });

  it('applies quiet hours across midnight even to automatic overrides', () => {
    const next = sanitize({ sendMode: 'auto', quietHours: { enabled: true, action: 'draft' } }, settings);
    expect(replyDecision(next, message, new Date(2026, 0, 1, 1))?.mode).toBe('draft');
    expect(replyDecision(next, message, new Date(2026, 0, 1, 13))?.mode).toBe('auto');
  });

  it('requires group mentions and blocks private contacts by number', () => {
    const next = sanitize({ groupMode: 'all', blockedNumbers: ['9876543210'] }, settings);
    expect(replyDecision(next, message)).toBeNull();
    expect(replyDecision(next, { ...message, number: '919000000000', group: true })).toBeNull();
    expect(replyDecision(next, { ...message, number: '919000000000', group: true, mentioned: true })).not.toBeNull();
  });
});

describe('Persisted settings', () => {
  it('loads legacy Groq model and phone lists and sanitizes incomplete nested settings', () => {
    const next = sanitize({ models: ['a', 'a'], allowedNumbers: ['+91 98765 43210'], delay: { minSeconds: 9 } });
    expect(next.providers.find(provider => provider.id === 'groq')?.models).toEqual(['a']);
    expect(next.allowedNumbers).toEqual([{ number: '919876543210', label: '' }]);
    expect(next.delay).toEqual({ minSeconds: 9, maxSeconds: 9, typing: false });
  });
});
