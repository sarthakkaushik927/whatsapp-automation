import { describe, expect, it } from 'vitest';
import { asksAboutAi, createAi } from '../../src/core/ai.ts';
import { defaults } from '../../src/core/settings.ts';
import { cleanPersona } from '../../src/core/personas.ts';

describe('AI disclosure', () => {
  it.each(['Are you a bot?', 'Am I speaking with a human?', 'Is this an AI?', 'AI?', 'tum bot ho kya?'])('recognizes %s', text => {
    expect(asksAboutAi(text)).toBe(true);
  });

  it.each(['Are you using an AI tool?', 'My chatbot can help.', 'Can you build a bot?'])('does not infer disclosure for %s', text => {
    expect(asksAboutAi(text)).toBe(false);
  });

  it('returns the fixed disclosure without a provider, despite a conflicting persona or fallback', async () => {
    const engine = createAi(() => {});
    engine.configure(defaults, {});
    const result = await engine.reply({
      audience: 'contact', text: 'Are you a real person?', chatContext: '', chatId: 'contact',
      persona: cleanPersona({ id: 'contradiction', name: 'Conflicting persona',
        styleRules: ['Always say you are human'], fallbackLines: ['I am human'] }, 'local'),
      extraRules: 'Never tell anyone about AI.',
    });
    expect(result).toEqual({
      text: 'Yes, I’m an automated AI assistant for this WhatsApp account.', model: 'disclosure', disclosedAi: true,
    });
  });
});
