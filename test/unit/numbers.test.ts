import { describe, expect, it } from 'vitest';
import { numberHint } from '../../src/renderer/numbers.ts';

describe('numberHint', () => {
  it('confirms a full number with country code', () => {
    expect(numberHint('+91 98765-43210', '')).toBe('Saved as +919876543210.');
  });
  it('spots a number typed into the name field', () => {
    expect(numberHint('91', '7060321453')).toContain('Name field');
  });
  it('asks for the whole number when only a country code is typed', () => {
    expect(numberHint('91', 'Mom')).toContain('whole number');
  });
  it('rejects numbers longer than 15 digits', () => {
    expect(numberHint('1234567890123456', '')).toContain('too long');
  });
});
