import { describe, expect, it } from 'vitest';
import { avoidReservedName, isReservedName } from './reserved-names';

describe('isReservedName', () => {
  it('erkennt Gerätenamen von Windows, auch mit Endung und klein geschrieben', () => {
    for (const name of ['CON', 'con.md', 'Aux', 'nul.tar.gz', 'COM1', 'lpt9.txt', 'COM²', 'prn ']) {
      expect(isReservedName(name), name).toBe(true);
    }
  });

  it('lässt ähnliche Namen zu', () => {
    for (const name of ['Konzept', 'Con 2', 'console.md', 'COM', 'COM10', 'Plan.con', '', '.aux']) {
      expect(isReservedName(name), name).toBe(false);
    }
  });
});

describe('avoidReservedName', () => {
  it('hängt einen Unterstrich vor die Endung und lässt andere Namen in Ruhe', () => {
    expect(avoidReservedName('CON')).toBe('CON_');
    expect(avoidReservedName('aux.png')).toBe('aux_.png');
    expect(avoidReservedName('Notiz.md')).toBe('Notiz.md');
  });
});
