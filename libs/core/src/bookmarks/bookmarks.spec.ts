import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import {
  Bookmarks,
  flattenBookmarks,
  parseBookmarks,
  type FileBookmark,
  type GroupBookmark,
} from './bookmarks';

const OBSIDIAN_FILE = JSON.stringify({
  items: [
    { type: 'file', ctime: 1, path: 'a.md' },
    {
      type: 'group',
      ctime: 2,
      title: 'Projekt',
      items: [
        { type: 'file', ctime: 3, path: 'p/b.md', subpath: '#Ziel', title: 'Ziel' },
        { type: 'search', ctime: 4, query: 'tag:#todo' },
      ],
    },
    { type: 'graph', ctime: 5, title: 'Graph', options: { depth: 2 } },
  ],
});

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  let time = 100;
  const bookmarks = new Bookmarks(adapter, { vault, now: () => time++ });
  await bookmarks.load();
  return { adapter, vault, bookmarks };
}

async function saved(adapter: MemoryVaultAdapter, bookmarks: Bookmarks): Promise<unknown> {
  await bookmarks.whenSaved();
  return JSON.parse(await adapter.read('.mycel/bookmarks.json'));
}

describe('parseBookmarks', () => {
  it('liest Gruppen und behält unbekannte Typen und Felder', () => {
    const items = parseBookmarks(JSON.parse(OBSIDIAN_FILE));
    expect(items.map((item) => item.type)).toEqual(['file', 'group', 'graph']);
    expect(items[2]?.['options']).toEqual({ depth: 2 });
    expect(flattenBookmarks(items).map((item) => item.type)).toEqual([
      'file',
      'file',
      'search',
      'graph',
    ]);
  });

  it('lässt unbrauchbare Einträge weg', () => {
    const items = parseBookmarks({
      items: [{ type: 'file' }, { path: 'x.md' }, 'text', { type: 'search', query: 'a' }],
    });
    expect(items).toEqual([{ type: 'search', query: 'a', ctime: 0 }]);
    expect(parseBookmarks(null)).toEqual([]);
    expect(parseBookmarks({ items: 3 })).toEqual([]);
  });
});

describe('Bookmarks', () => {
  it('liest die Datei aus .obsidian, wenn es keine eigene gibt', async () => {
    const { bookmarks } = await setup({ '.obsidian/bookmarks.json': OBSIDIAN_FILE });
    expect(bookmarks.items).toHaveLength(3);
    expect(bookmarks.findFile('p/b.md', '#Ziel')?.title).toBe('Ziel');
    expect(bookmarks.findFile('p/b.md')).toBeNull();
  });

  it('zieht die eigene Datei vor und schreibt nur dorthin', async () => {
    const { adapter, bookmarks } = await setup({
      '.obsidian/bookmarks.json': OBSIDIAN_FILE,
      '.mycel/bookmarks.json': JSON.stringify({ items: [{ type: 'file', path: 'c.md' }] }),
    });
    expect(bookmarks.items).toEqual([{ type: 'file', path: 'c.md', ctime: 0 }]);

    bookmarks.add({ type: 'url', url: 'https://example.org' });
    expect(await saved(adapter, bookmarks)).toEqual({
      items: [
        { type: 'file', path: 'c.md', ctime: 0 },
        { type: 'url', url: 'https://example.org', ctime: 100 },
      ],
    });
    expect(await adapter.read('.obsidian/bookmarks.json')).toBe(OBSIDIAN_FILE);
  });

  it('übergeht kaputte Dateien', async () => {
    const { bookmarks } = await setup({ '.mycel/bookmarks.json': '{ kaputt' });
    expect(bookmarks.items).toEqual([]);
  });

  it('fügt in Gruppen ein, entfernt und legt an dieselbe Stelle zurück', async () => {
    const { bookmarks } = await setup({ '.obsidian/bookmarks.json': OBSIDIAN_FILE });
    const events: string[] = [];
    bookmarks.on((event) => events.push(event.type));
    const group = bookmarks.items[1] as GroupBookmark;
    const added = bookmarks.add({ type: 'file', path: 'd.md' }, group, 0);
    expect(group.items[0]).toBe(added);

    const target = group.items[1] as FileBookmark;
    const place = bookmarks.remove(target);
    expect(place).toEqual({ group, index: 1 });
    expect(bookmarks.remove(target)).toBeNull();

    bookmarks.add(target, place?.group, place?.index);
    expect(group.items[1]).toBe(target);
    expect(target.ctime).toBe(3);
    expect(events).toEqual(['changed', 'changed', 'changed']);
  });

  it('benennt um; ein leerer Titel nimmt ihn weg', async () => {
    const { bookmarks } = await setup();
    const item = bookmarks.add({ type: 'file', path: 'a.md' });
    bookmarks.rename(item, '  Start ');
    expect(item.title).toBe('Start');
    bookmarks.rename(item, '');
    expect('title' in item).toBe(false);
  });

  it('verschiebt innerhalb einer Liste und in Gruppen', async () => {
    const { bookmarks } = await setup();
    const a = bookmarks.add({ type: 'file', path: 'a.md' });
    const b = bookmarks.add({ type: 'file', path: 'b.md' });
    const group = bookmarks.add({ type: 'group', title: 'G', items: [] });

    expect(bookmarks.move(a, null, 2)).toBe(true);
    expect(bookmarks.items).toEqual([b, a, group]);
    expect(bookmarks.move(b, group)).toBe(true);
    expect(group.items).toEqual([b]);
    expect(bookmarks.items).toEqual([a, group]);
  });

  it('schiebt keine Gruppe in sich selbst', async () => {
    const { bookmarks } = await setup();
    const outer = bookmarks.add({ type: 'group', title: 'Außen', items: [] });
    const inner = bookmarks.add({ type: 'group', title: 'Innen', items: [] }, outer);
    expect(bookmarks.move(outer, outer)).toBe(false);
    expect(bookmarks.move(outer, inner)).toBe(false);
    expect(bookmarks.move(inner, null, 0)).toBe(true);
  });

  it('folgt Umbenennungen von Dateien und Ordnern', async () => {
    const { adapter, vault, bookmarks } = await setup({ 'p/b.md': '', 'p/c.md': '' });
    bookmarks.add({ type: 'file', path: 'p/b.md', subpath: '#Ziel' });
    bookmarks.add({ type: 'folder', path: 'p' });

    await vault.rename(vault.getFile('p/b.md')!, 'p/neu.md');
    expect(bookmarks.findFile('p/neu.md', '#Ziel')).not.toBeNull();

    await vault.rename(vault.getFolder('p')!, 'q');
    expect(bookmarks.getBookmarks()).toMatchObject([
      { type: 'file', path: 'q/neu.md' },
      { type: 'folder', path: 'q' },
    ]);
    expect(await saved(adapter, bookmarks)).toMatchObject({
      items: [{ path: 'q/neu.md' }, { path: 'q' }],
    });
  });

  it('behält Lesezeichen gelöschter Dateien', async () => {
    const { vault, bookmarks } = await setup({ 'a.md': '' });
    bookmarks.add({ type: 'file', path: 'a.md' });
    await vault.trash(vault.getFile('a.md')!);
    expect(bookmarks.findFile('a.md')).not.toBeNull();
  });
});
