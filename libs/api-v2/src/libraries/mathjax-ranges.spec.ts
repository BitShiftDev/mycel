import { describe, expect, it } from 'vitest';
import { fillMathJaxRangeGaps, type MathJaxRange } from './mathjax-ranges';

describe('fillMathJaxRangeGaps', () => {
  it('füllt Lücken als gewöhnliches Zeichen und lässt vorhandene Bereiche unverändert', () => {
    const symbols: MathJaxRange = [0x2000, 0x209f, 0, 'mo'];
    const letterlike: MathJaxRange = [0x2100, 0x214f, 0, 'mi'];
    const ranges: MathJaxRange[] = [[0x20, 0x7f, 3, 'mo'], symbols, letterlike];
    expect(fillMathJaxRangeGaps(ranges)).toBe(3);
    expect(ranges).toEqual([
      [0x0, 0x1f, 0, 'mo'],
      [0x20, 0x7f, 3, 'mo'],
      [0x80, 0x1fff, 0, 'mo'],
      symbols,
      // Hier liegt `€` (U+20AC).
      [0x20a0, 0x20ff, 0, 'mo'],
      letterlike,
    ]);
    // Vorhandene Einträge bleiben dieselben Objekte.
    expect(ranges[3]).toBe(symbols);
  });

  it('ändert beim zweiten Aufruf nichts', () => {
    const ranges: MathJaxRange[] = [
      [0x20, 0x7f, 3, 'mo'],
      [0xa0, 0xbf, 0, 'mo'],
    ];
    fillMathJaxRangeGaps(ranges);
    const copy = ranges.map((range) => [...range]);
    expect(fillMathJaxRangeGaps(ranges)).toBe(0);
    expect(ranges).toEqual(copy);
  });
});
