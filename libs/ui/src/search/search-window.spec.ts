import {
  buildOffsets,
  estimateItemHeight,
  extendWindow,
  visibleWindow,
  WINDOW_ALL_BELOW,
  WINDOW_MIN_ITEMS,
} from './search-window';
import type { SearchResultItem } from './search-results';

const item = (excerpts: number, hiddenMatches = 0): SearchResultItem => ({
  path: 'a.md',
  name: 'a',
  folder: '',
  matchCount: excerpts + hiddenMatches,
  excerpts: Array.from({ length: excerpts }, () => ({ parts: [], from: 0, to: 0 })),
  hiddenMatches,
});

describe('estimateItemHeight', () => {
  it('rechnet eine Zeile für zugeklappte und leere Dateien, mehr mit Textstellen', () => {
    expect(estimateItemHeight(item(3), true)).toBe(28);
    expect(estimateItemHeight(item(0), false)).toBe(28);
    const one = estimateItemHeight(item(1), false);
    expect(estimateItemHeight(item(3), false)).toBeGreaterThan(one);
    // Die Zeile „weitere Treffer“ kostet eine Textstelle.
    expect(estimateItemHeight(item(1, 4), false)).toBe(estimateItemHeight(item(2), false));
  });
});

describe('buildOffsets', () => {
  it('summiert die Höhen, das letzte Element ist die Gesamthöhe', () => {
    const offsets = buildOffsets(4, (i) => (i + 1) * 10);
    expect([...offsets]).toEqual([0, 10, 30, 60, 100]);
  });

  it('kommt mit einer leeren Liste zurecht', () => {
    expect([...buildOffsets(0, () => 1)]).toEqual([0]);
  });
});

describe('visibleWindow', () => {
  const uniform = (count: number, height = 30) => buildOffsets(count, () => height);

  it('zeichnet kleine Listen vollständig', () => {
    const offsets = uniform(WINDOW_ALL_BELOW);
    expect(visibleWindow(offsets, 500, 900)).toEqual({
      start: 0,
      end: WINDOW_ALL_BELOW,
      before: 0,
      after: 0,
    });
  });

  it('beginnt am Anfang der Liste und lässt den Rest als Polster', () => {
    const offsets = uniform(10_000);
    const window = visibleWindow(offsets, 0, 800, 600);
    expect(window.start).toBe(0);
    expect(window.before).toBe(0);
    // 800 + 600 Rand = 1.400 px bei 30 px je Datei, also 47 Dateien.
    expect(window.end).toBe(47);
    expect(window.before + (window.end - window.start) * 30 + window.after).toBe(300_000);
  });

  it('folgt dem Sichtbereich in der Mitte und hält die Gesamthöhe', () => {
    const offsets = uniform(10_000);
    const window = visibleWindow(offsets, 150_000, 150_800, 600);
    expect(window.start * 30).toBeLessThanOrEqual(149_400);
    expect(window.end * 30).toBeGreaterThanOrEqual(151_400);
    expect(window.before).toBe(window.start * 30);
    expect(window.before + (window.end - window.start) * 30 + window.after).toBe(300_000);
    expect(window.end - window.start).toBeLessThan(100);
  });

  it('endet an der letzten Datei, auch wenn man darüber hinaus scrollt', () => {
    const offsets = uniform(1_000);
    const window = visibleWindow(offsets, 29_900, 30_700, 600);
    expect(window.end).toBe(1_000);
    expect(window.after).toBe(0);
    expect(window.start).toBeLessThan(1_000);
    const past = visibleWindow(offsets, 90_000, 90_800, 600);
    expect(past.start).toBe(999);
    expect(past.end).toBe(1_000);
  });

  it('zeichnet mindestens ein paar Dateien, auch wenn der Bereich noch keine Höhe hat', () => {
    const window = visibleWindow(uniform(5_000), 0, 0, 0);
    expect(window.end - window.start).toBe(WINDOW_MIN_ITEMS);
  });

  it('kommt mit ungleichen Höhen zurecht', () => {
    const offsets = buildOffsets(2_000, (i) => (i % 10 === 0 ? 400 : 28));
    const window = visibleWindow(offsets, 20_000, 20_800, 600);
    expect(offsets[window.start]).toBeLessThanOrEqual(19_400);
    expect(offsets[window.end]).toBeGreaterThanOrEqual(21_400);
  });
});

describe('extendWindow', () => {
  it('verlängert bis zum gewünschten Ende und passt das Polster an', () => {
    const offsets = buildOffsets(1_000, () => 30);
    const base = visibleWindow(offsets, 0, 800);
    const longer = extendWindow(offsets, base, 200);
    expect(longer).toMatchObject({ start: 0, end: 200, after: 800 * 30 });
    expect(extendWindow(offsets, base, 10)).toBe(base);
    expect(extendWindow(offsets, base, 5_000).end).toBe(1_000);
  });
});
