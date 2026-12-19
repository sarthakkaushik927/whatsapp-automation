import { describe, expect, it } from 'vitest';
import { defaults } from '../../src/core/settings.ts';
import type { AppState } from '../../src/shared/types.ts';
import { replySummary, setupSteps } from '../../src/renderer/setup.ts';

function state(patch: Partial<AppState> = {}): AppState {
  return {
    settings: { ...defaults }, providerKeys: [], drafts: [], personas: [], activity: [],
    models: { providerId: 'groq', available: [], active: [], cooling: [] },
    whatsapp: { status: 'qr', me: null, busy: false, qr: 'data:', error: null },
    browser: { path: 'chrome', source: 'installed', downloadProgress: null, error: null },
    ...patch,
  } as unknown as AppState;
}

describe('setupSteps', () => {
  it('starts with everything but the rules summary to do', () => {
    const steps = setupSteps(state());
    expect(steps.map(step => step.id)).toEqual(['notice', 'provider', 'whatsapp', 'rules', 'enable']);
    expect(steps.filter(step => step.done).map(step => step.id)).toEqual(['rules']);
  });
  it('counts a provider as connected only with a key and at least one model', () => {
    const keyed = state({ providerKeys: ['groq'] });
    expect(setupSteps(keyed)[1]?.done).toBe(false);
    const ready = state({ providerKeys: ['groq'], models: { providerId: 'groq', available: ['m'], active: ['m'], cooling: [] } });
    expect(setupSteps(ready)[1]?.done).toBe(true);
  });
  it('does not need a key for a local Ollama provider', () => {
    const local = state({ models: { providerId: 'ollama', available: ['m'], active: ['m'], cooling: [] } });
    local.settings = { ...local.settings, activeProviderId: 'ollama' };
    expect(setupSteps(local)[1]?.done).toBe(true);
  });
  it('asks for a browser before the QR code', () => {
    const noBrowser = state({ browser: { path: null, source: null, downloadProgress: null, error: null } });
    expect(setupSteps(noBrowser)[2]?.detail).toContain('Chrome');
  });
});

describe('replySummary', () => {
  it('describes the default rules', () => {
    expect(replySummary(defaults)).toBe('Everyone, no groups, replies wait in Drafts.');
  });
  it('describes an allowlist', () => {
    expect(replySummary({ ...defaults, replyMode: 'allowlist', allowedNumbers: [{ number: '919876543210', label: '' }] }))
      .toBe('Only 1 allowed number, no groups, replies wait in Drafts.');
  });
});
