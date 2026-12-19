import { describe, expect, it } from 'vitest';
import { candidateModels } from '../../src/core/ai.ts';

describe('candidateModels', () => {
  const available = ['a', 'b', 'c', 'd', 'e'];
  it('rotates through the selected models only when fallback is off', () => {
    expect(candidateModels(['a', 'b'], available, 1, false)).toEqual(['b', 'a']);
  });
  it('adds up to three other available models after the selected ones', () => {
    expect(candidateModels(['a'], available, 0, true)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('never repeats a selected model in the fallback list', () => {
    expect(candidateModels(['c', 'a'], available, 0, true)).toEqual(['c', 'a', 'b', 'd', 'e']);
  });
  it('uses everything available when nothing is selected', () => {
    expect(candidateModels(available, available, 2, true)).toEqual(['c', 'd', 'e', 'a']);
  });
});
