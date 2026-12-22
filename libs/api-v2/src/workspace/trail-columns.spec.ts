import { describe, expect, it } from 'vitest';
import { columnsFitting, firstColumn } from './trail-columns';

describe('columnsFitting', () => {
  it('zeigt höchstens zwei Spalten und auf schmaler Fläche nur eine', () => {
    expect(columnsFitting(2400, 5)).toBe(2);
    expect(columnsFitting(680, 2)).toBe(2);
    expect(columnsFitting(679, 2)).toBe(1);
    expect(columnsFitting(2400, 1)).toBe(1);
  });

  it('rechnet die Streifen mit ein, aber nur bis zu ihrem Höchstanteil', () => {
    expect(columnsFitting(700, 3)).toBe(1);
    expect(columnsFitting(724, 3)).toBe(2);
    expect(columnsFitting(1100, 40)).toBe(2);
  });
});

describe('firstColumn', () => {
  it('beginnt so, dass der Fokus rechts steht', () => {
    expect(firstColumn(4, 2, 3, -1)).toBe(2);
    expect(firstColumn(4, 2, 0, -1)).toBe(0);
  });

  it('bleibt stehen, solange der Fokus in einer offenen Spalte liegt', () => {
    expect(firstColumn(4, 2, 2, 2)).toBe(2);
    expect(firstColumn(4, 2, 3, 2)).toBe(2);
  });

  it('wandert nur bis zum Fokus und nie über das Ende hinaus', () => {
    expect(firstColumn(4, 2, 1, 2)).toBe(1);
    expect(firstColumn(4, 2, 3, 0)).toBe(2);
    expect(firstColumn(2, 2, 1, 1)).toBe(0);
  });
});
