import { describe, expect, it } from 'vitest';
import { gapAt, slotAt } from './table-geometry';

const EDGES = [10, 50, 150, 200];

describe('table-geometry', () => {
  it('findet die Spalte unter der Stelle, außerhalb die nächste', () => {
    expect([0, 10, 49, 50, 149, 150, 999].map((x) => slotAt(EDGES, x))).toEqual([
      0, 0, 0, 1, 1, 2, 2,
    ]);
    expect(slotAt([0], 5)).toBe(0);
  });

  it('findet die nächste Kante', () => {
    expect([-5, 29, 31, 101, 170, 180, 999].map((x) => gapAt(EDGES, x))).toEqual([
      0, 0, 1, 2, 2, 3, 3,
    ]);
  });
});
