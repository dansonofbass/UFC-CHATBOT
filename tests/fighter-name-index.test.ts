import { describe, expect, it } from 'vitest';
import { fighterNameIndexCount, recognizeFighterName } from '../src/lib/fighter-name-index';

describe('names-only historical UFC fighter index', () => {
  it('contains the full imported source roster and resolves known names', () => {
    expect(fighterNameIndexCount()).toBe(4630);
    expect(recognizeFighterName('Ilia Topuria')?.name).toBe('Ilia Topuria');
    expect(recognizeFighterName('tell me everything about ilia tuporia')?.name).toBe('Ilia Topuria');
    expect(recognizeFighterName('Tell me about Khabib Nurmagomedov')?.name).toBe('Khabib Nurmagomedov');
    expect(recognizeFighterName('Merab')?.name).toBe('Merab Dvalishvili');
    expect(recognizeFighterName('tell me about merab records')?.name).toBe('Merab Dvalishvili');
    expect(recognizeFighterName('give me charles oleviera records')?.name).toBe('Charles Oliveira');
    expect(recognizeFighterName('Charles Oliveira')?.name).toBe('Charles Oliveira');
  });
  it('does not classify arbitrary unknown people or unrelated subjects as UFC fighters', () => {
    expect(recognizeFighterName('Who is Professor Unknown Person?')).toBeUndefined();
    expect(recognizeFighterName('Tell me about the weather in Helsinki')).toBeUndefined();
    expect(recognizeFighterName('Islam')).toBeUndefined();
  });
  it('retains the underlying UFCStats reference for name attribution only', () => {
    expect(recognizeFighterName('Ilia Topuria')?.source).toMatch(/^https:\/\/ufcstats\.com\/fighter-details\/[a-f0-9]+$/);
  });
});
