import { describe, expect, it } from 'vitest';
import { normalizePath } from './normalize-path';

describe('normalizePath', () => {
  it.each([
    ['Ordner/Notiz.md', 'Ordner/Notiz.md'],
    ['/Ordner/Notiz.md/', 'Ordner/Notiz.md'],
    ['Ordner//Unter///Notiz.md', 'Ordner/Unter/Notiz.md'],
    ['Ordner\\Notiz.md', 'Ordner/Notiz.md'],
    ['Meine Notiz.md', 'Meine Notiz.md'],
    ['', '/'],
    ['/', '/'],
  ])('%j → %j', (input, expected) => {
    expect(normalizePath(input)).toBe(expected);
  });

  it('composes decomposed umlauts (macOS file names) to NFC', () => {
    const decomposed = 'Übersicht.md';
    expect(normalizePath(decomposed)).toBe('Übersicht.md');
  });
});
