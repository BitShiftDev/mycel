import { describe, expect, it } from 'vitest';
import { mergeJson } from './merge-json';

describe('mergeJson', () => {
  it('übernimmt verschiedene Schlüssel von beiden Seiten, auch gelöschte und verschachtelte', () => {
    const base = { a: 1, b: { x: 1, y: 1 }, weg: true };
    const mine = { a: 2, b: { x: 2, y: 1 }, weg: true };
    const theirs = { b: { y: 3, x: 1 }, a: 1, neu: null };
    expect(mergeJson(base, mine, theirs)).toEqual({
      value: { a: 2, b: { x: 2, y: 3 }, neu: null },
      conflict: false,
    });
  });

  it('behält bei demselben Schlüssel den eigenen Wert und meldet den Konflikt', () => {
    expect(mergeJson({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 3, b: 2 })).toEqual({
      value: { a: 2, b: 2 },
      conflict: true,
    });
    expect(mergeJson({ a: 1 }, {}, { a: 2 })).toEqual({ value: {}, conflict: true });
    expect(mergeJson({ a: 1 }, { a: 1 }, {})).toEqual({ value: {}, conflict: false });
  });

  it('führt Listen von Namen und von Einträgen mit Kennung zusammen', () => {
    expect(mergeJson(['a', 'b'], ['a', 'b', 'c'], ['b', 'd'])).toEqual({
      value: ['b', 'c', 'd'],
      conflict: false,
    });
    const [one, two] = [
      { id: '1', name: 'eins' },
      { id: '2', name: 'zwei' },
    ];
    expect(mergeJson([one], [{ ...one, name: 'neu' }], [one, two])).toEqual({
      value: [{ id: '1', name: 'neu' }, two],
      conflict: false,
    });
  });

  it('nimmt andere Listen als einen Wert', () => {
    expect(mergeJson([1], [1, 2], [1, 3])).toEqual({ value: [1, 2], conflict: true });
    expect(mergeJson(['a'], ['a', 'a'], ['b'])).toMatchObject({ conflict: true });
  });

  it('kommt ohne gemeinsame Fassung aus', () => {
    expect(mergeJson(undefined, { a: 1, b: 1 }, { b: 1, c: 1 })).toEqual({
      value: { a: 1, b: 1, c: 1 },
      conflict: false,
    });
  });
});
