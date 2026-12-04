import type { BookmarkItem, GroupBookmark } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import { bookmarkTitle } from './bookmark-display';
import { bookmarkGroups, bookmarkRows, containsBookmark, dropPosition } from './bookmark-tree';

const inner: GroupBookmark = {
  type: 'group',
  title: 'Innen',
  ctime: 0,
  items: [{ type: 'search', query: 'tag:#a', ctime: 0 }],
};
const outer: GroupBookmark = {
  type: 'group',
  title: 'Außen',
  ctime: 0,
  items: [{ type: 'file', path: 'p/a.md', subpath: '#Ziel', ctime: 0 }, inner],
};
const items: BookmarkItem[] = [{ type: 'file', path: 'b.md', ctime: 0 }, outer];

describe('bookmarkRows', () => {
  it('rückt Gruppeninhalte ein und lässt Zugeklapptes weg', () => {
    const rows = bookmarkRows(items, new Set());
    expect(rows.map((row) => [bookmarkTitle(row.item), row.depth])).toEqual([
      ['b', 0],
      ['Außen', 0],
      ['Ziel', 1],
      ['Innen', 1],
      ['tag:#a', 2],
    ]);
    expect(rows[4]?.parent).toBe(inner);
    expect(bookmarkRows(items, new Set([inner])).map((row) => row.depth)).toEqual([0, 0, 1, 1]);
    expect(bookmarkRows(items, new Set([outer]))).toHaveLength(2);
  });
});

describe('dropPosition', () => {
  it('teilt Einträge in zwei und Gruppen in drei Zonen', () => {
    expect(dropPosition(5, 20, false)).toBe('before');
    expect(dropPosition(15, 20, false)).toBe('after');
    expect(dropPosition(2, 20, true)).toBe('before');
    expect(dropPosition(10, 20, true)).toBe('inside');
    expect(dropPosition(18, 20, true)).toBe('after');
  });
});

describe('bookmarkGroups', () => {
  it('listet alle Gruppen mit Tiefe', () => {
    expect(bookmarkGroups(items)).toEqual([
      { group: outer, depth: 0 },
      { group: inner, depth: 1 },
    ]);
  });

  it('erkennt verschachtelte Einträge', () => {
    expect(containsBookmark(outer, inner.items[0]!)).toBe(true);
    expect(containsBookmark(inner, outer)).toBe(false);
  });
});
