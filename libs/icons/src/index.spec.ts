import { describe, expect, it } from 'vitest';
import { mycelIconEntries } from './index';

describe('mycelIconEntries', () => {
  const entries = new Map(mycelIconEntries());

  it('resolves older Lucide names to the current icon', () => {
    expect(entries.get('home')).toBe(entries.get('house'));
    expect(entries.get('filter')).toBe(entries.get('funnel'));
    expect(entries.get('loader-2')).toBe(entries.get('loader-circle'));
    expect(entries.get('edit-3')).toBe(entries.get('pen-line'));
  });

  it('resolves old names from the former Obsidian icon set by meaning', () => {
    expect(entries.get('hashtag')).toBe(entries.get('hash'));
    expect(entries.get('sync')).toBe(entries.get('refresh-cw'));
    expect(entries.get('checkbox-glyph')).toBe(entries.get('square-check'));
    expect(entries.get('number-list-glyph')).toBe(entries.get('list-ordered'));
  });

  it('has no alias without an icon', () => {
    for (const [name, source] of entries) expect(source, name).toContain('<svg');
  });
});
