import type { HeadingCache } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import {
  activeOutlineEntry,
  outlineEntries,
  visibleActiveEntry,
  visibleOutline,
} from './outline-entries';

function heading(level: number, text: string, offset: number): HeadingCache {
  const loc = { line: 0, col: 0, offset };
  return { heading: text, level, position: { start: loc, end: loc } };
}

const HEADINGS = [
  heading(1, 'Titel', 0),
  heading(3, 'Tief', 10),
  heading(2, 'Mitte', 20),
  heading(3, 'Detail', 30),
  heading(2, 'Mitte', 40),
  heading(1, 'Anhang', 50),
];

describe('outlineEntries', () => {
  it('rückt nach Verschachtelung ein, ohne leere Stufen', () => {
    const entries = outlineEntries(HEADINGS);
    expect(entries.map((entry) => [entry.heading, entry.depth, entry.hasChildren])).toEqual([
      ['Titel', 0, true],
      ['Tief', 1, false],
      ['Mitte', 1, true],
      ['Detail', 2, false],
      ['Mitte', 1, false],
      ['Anhang', 0, false],
    ]);
  });

  it('vergibt eindeutige Schlüssel für gleiche Überschriften', () => {
    const keys = outlineEntries(HEADINGS).map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys[2]).toBe('2:Mitte:0');
    expect(keys[4]).toBe('2:Mitte:1');
  });

  it('beginnt mit einer tieferen Überschrift ohne Einrückung', () => {
    expect(outlineEntries([heading(2, 'A', 0), heading(1, 'B', 5)]).map((e) => e.depth)).toEqual([
      0, 0,
    ]);
  });
});

describe('visibleOutline', () => {
  const entries = outlineEntries(HEADINGS);

  it('blendet die Kinder zugeklappter Überschriften aus', () => {
    const visible = visibleOutline(entries, new Set(['1:Titel:0']));
    expect(visible.map((entry) => entry.heading)).toEqual(['Titel', 'Anhang']);
    const inner = visibleOutline(entries, new Set(['2:Mitte:0']));
    expect(inner.map((entry) => entry.heading)).toEqual([
      'Titel',
      'Tief',
      'Mitte',
      'Mitte',
      'Anhang',
    ]);
  });

  it('zeigt Treffer des Filters samt Eltern und übergeht Zugeklapptes', () => {
    const visible = visibleOutline(entries, new Set(['1:Titel:0']), ' detail ');
    expect(visible.map((entry) => entry.heading)).toEqual(['Titel', 'Mitte', 'Detail']);
  });
});

describe('activeOutlineEntry', () => {
  const entries = outlineEntries(HEADINGS);

  it('findet die Überschrift des Abschnitts am Cursor', () => {
    expect(activeOutlineEntry(entries, 35)?.heading).toBe('Detail');
    expect(activeOutlineEntry(entries, 20)?.heading).toBe('Mitte');
    expect(activeOutlineEntry(outlineEntries([heading(1, 'A', 5)]), 2)).toBeNull();
    expect(activeOutlineEntry(entries, null)).toBeNull();
  });

  it('zeigt bei zugeklappten Abschnitten auf die sichtbare Überschrift darüber', () => {
    const visible = visibleOutline(entries, new Set(['1:Titel:0']));
    expect(visibleActiveEntry(visible, activeOutlineEntry(entries, 35))?.heading).toBe('Titel');
  });
});
