// @vitest-environment jsdom
import { Bookmarks, MemoryVaultAdapter, Workbench, type GroupBookmark } from '@mycel/api-v2';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { BookmarksInstance } from './bookmarks-instance';

function setup() {
  const vault = new MemoryVaultAdapter({
    '.obsidian/bookmarks.json': JSON.stringify({
      items: [
        { type: 'file', ctime: 1, path: 'a.md' },
        {
          type: 'group',
          ctime: 2,
          title: 'G',
          items: [{ type: 'file', ctime: 3, path: 'p/b.md', subpath: '#Ziel' }],
        },
      ],
    }),
  });
  const workbench = new Workbench({
    document,
    vault,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  return { vault, workbench, app: new App(workbench) };
}

describe('app.internalPlugins: bookmarks', () => {
  it('ist aktiv und zeigt die Einträge der Workbench', async () => {
    const { vault, workbench, app } = setup();
    const store = new Bookmarks(vault);
    await store.load();
    workbench.provideBookmarks(store);

    const wrapper = app.internalPlugins.getPluginById('bookmarks');
    expect(wrapper?.enabled).toBe(true);
    const instance = wrapper?.instance as BookmarksInstance;
    expect(instance.items).toBe(store.items);
    expect(instance.getBookmarks().map((item) => item['path'])).toEqual(['a.md', 'p/b.md']);
    expect(instance.getItemTitle(instance.getBookmarks()[1]!)).toBe('b#Ziel');
  });

  it('meldet Änderungen als changed und schreibt über die Workbench', async () => {
    const { vault, workbench, app } = setup();
    const store = new Bookmarks(vault);
    await store.load();
    workbench.provideBookmarks(store);
    const instance = app.internalPlugins.getPluginById('bookmarks')?.instance as BookmarksInstance;
    const changed = vi.fn();
    instance.on('changed', changed);

    instance.addItem({ type: 'search', query: 'tag:#x' }, store.items[1] as GroupBookmark);
    expect((store.items[1] as GroupBookmark).items).toHaveLength(2);
    instance.removeItem(store.items[0]!);
    expect(store.items).toHaveLength(1);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('ist ohne Speicher leer und wirft beim Schreiben mit Klartext', () => {
    const { app } = setup();
    const instance = app.internalPlugins.getPluginById('bookmarks')?.instance as BookmarksInstance;
    expect(instance.items).toEqual([]);
    expect(() => instance.addItem({ type: 'file', path: 'a.md' })).toThrow(/nicht geladen/);
  });

  it('meldet Gliederung, Wortzähler und Fußnoten als aktiv', () => {
    const { app } = setup();
    for (const id of ['outline', 'word-count', 'footnotes']) {
      expect(app.internalPlugins.getEnabledPluginById(id)?.id).toBe(id);
    }
  });
});
