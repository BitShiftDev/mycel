import { describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from './memory-vault-adapter';
import { Vault, type VaultEvent } from './vault';
import { VaultFile, VaultFolder } from './vault-entry';

/** Vault über einem Speicher-Adapter mit fortlaufender Uhr, Ereignisse als lesbare Liste. */
async function setup(initial: Record<string, string> = {}) {
  let time = 1;
  const adapter = new MemoryVaultAdapter(initial, () => time++);
  const vault = new Vault(adapter, { name: 'Test' });
  const events: string[] = [];
  vault.on((event: VaultEvent) =>
    events.push(
      event.type === 'rename'
        ? `rename ${event.oldPath} -> ${event.entry.path}`
        : `${event.type} ${event.entry.path}`,
    ),
  );
  await vault.load();
  return { adapter, vault, events, tick: () => time++ };
}

describe('Vault', () => {
  it('loads the tree and reports every entry as created', async () => {
    const { vault, events } = await setup({ 'a.md': 'A', 'Ordner/b.md': 'B', 'Ordner/c.png': '' });

    expect(events).toEqual([
      'create Ordner',
      'create Ordner/b.md',
      'create Ordner/c.png',
      'create a.md',
    ]);
    const folder = vault.getFolder('Ordner');
    expect(folder).toBeInstanceOf(VaultFolder);
    expect(folder?.children.map((child) => child.name)).toEqual(['b.md', 'c.png']);
    expect(vault.getFile('Ordner/b.md')?.parent).toBe(folder);
    expect(vault.markdownFiles().map((file) => file.path)).toEqual(['Ordner/b.md', 'a.md']);
    expect(vault.root.isRoot()).toBe(true);
  });

  it('hides dot folders such as the config folder', async () => {
    const { vault } = await setup({ '.obsidian/app.json': '{}', '.mycel/x.json': '', 'a.md': '' });

    expect(vault.allEntries().map((entry) => entry.path)).toEqual(['a.md']);
    await expect(vault.create('.mycel/neu.md', '')).rejects.toThrow(/versteckt/);
  });

  it('derives basename and extension from the name', async () => {
    const { vault } = await setup({ 'Ordner/Notiz.v2.md': '', '.ohne': '', README: '' });
    const file = vault.getFile('Ordner/Notiz.v2.md');

    expect(file).toBeInstanceOf(VaultFile);
    expect([file?.name, file?.basename, file?.extension]).toEqual([
      'Notiz.v2.md',
      'Notiz.v2',
      'md',
    ]);
    expect([vault.getFile('README')?.basename, vault.getFile('README')?.extension]).toEqual([
      'README',
      '',
    ]);
  });

  it('creates files with missing parent folders and refuses duplicates', async () => {
    const { vault, events, adapter } = await setup();

    const file = await vault.create('Neu/Unter/Notiz.md', '# Hallo');

    expect(events).toEqual(['create Neu', 'create Neu/Unter', 'create Neu/Unter/Notiz.md']);
    expect(await adapter.read('Neu/Unter/Notiz.md')).toBe('# Hallo');
    expect(await vault.cachedRead(file)).toBe('# Hallo');
    await expect(vault.create('Neu/Unter/Notiz.md', '')).rejects.toThrow(/existiert bereits/);
    await expect(vault.createFolder('Neu')).rejects.toThrow(/existiert bereits/);
  });

  it('überschreibt beim Anlegen nichts, was nur auf der Festplatte steht', async () => {
    const { adapter, vault } = await setup();
    await adapter.write('Neu.md', 'von nebenan');
    await adapter.write('Bild.png', 'Bild');
    await expect(vault.create('Neu.md', '')).rejects.toThrow('existiert bereits');
    await expect(vault.createBinary('Bild.png', new ArrayBuffer(0))).rejects.toThrow('existiert');
    expect(await adapter.read('Neu.md')).toBe('von nebenan');
    expect(await adapter.read('Bild.png')).toBe('Bild');
    // Danach kennt der Vault die Datei, der Nutzer findet sie im Dateibaum.
    expect(vault.getFile('Neu.md')).not.toBeNull();
  });

  it('öffnet trotz unlesbarer Ordner und Dateien', async () => {
    const adapter = new MemoryVaultAdapter({ 'a.md': '', 'Zu/b.md': '', 'c.md': '' });
    const list = adapter.list.bind(adapter);
    const stat = adapter.stat.bind(adapter);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    adapter.list = async (folder) => {
      if (folder === 'Zu') throw new Error('EACCES');
      return list(folder);
    };
    adapter.stat = async (path) => {
      if (path === 'c.md') throw new Error('EACCES');
      return stat(path);
    };
    const vault = new Vault(adapter);
    await vault.load();
    expect(vault.allEntries().map((entry) => entry.path)).toEqual(['Zu', 'a.md']);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    adapter.list = async () => {
      throw new Error('EACCES');
    };
    await expect(new Vault(adapter).load()).rejects.toThrow('EACCES');
  });

  it('fragt die Dateien eines Ordners beim Einlesen gleichzeitig ab und behält die Reihenfolge', async () => {
    const names = Array.from({ length: 150 }, (_, i) => `n${String(i).padStart(3, '0')}.md`);
    const adapter = new MemoryVaultAdapter(Object.fromEntries(names.map((name) => [name, ''])));
    const stat = adapter.stat.bind(adapter);
    let running = 0;
    let most = 0;
    adapter.stat = async (path) => {
      most = Math.max(most, ++running);
      // Die erste Datei antwortet als letzte ihrer Gruppe.
      await new Promise((resolve) => setTimeout(resolve, path === 'n000.md' ? 20 : 0));
      running--;
      return stat(path);
    };
    const vault = new Vault(adapter);
    await vault.load();

    expect(vault.files().map((file) => file.path)).toEqual(names);
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(64);
  });

  it('behält beim Speichern Windows-Zeilenenden', async () => {
    const { adapter, vault } = await setup({ 'a.md': 'eins\r\nzwei\r\n' });
    const file = vault.getFile('a.md')!;
    const text = await vault.reconcile(file, () => ({ text: 'eins\nneu\n', conflict: false }));
    expect(text).toBe('eins\nneu\n');
    expect(await adapter.read('a.md')).toBe('eins\r\nneu\r\n');
    expect(await vault.cachedRead(file)).toBe('eins\r\nneu\r\n');
  });

  it('modifies files and reports it once', async () => {
    const { vault, events } = await setup({ 'a.md': 'alt' });
    const file = vault.getFile('a.md')!;
    events.length = 0;

    await vault.modify(file, 'neu');
    expect(await vault.read(file)).toBe('neu');
    expect(await vault.process(file, (data) => data.toUpperCase())).toBe('NEU');
    await vault.append(file, '!');

    expect(await vault.cachedRead(file)).toBe('NEU!');
    expect(events).toEqual(['modify a.md', 'modify a.md', 'modify a.md']);
  });

  it('renames folders and reports the old path of every moved entry', async () => {
    const { vault, events, adapter } = await setup({ 'A/x.md': '', 'A/B/y.md': '' });
    const folder = vault.getFolder('A')!;
    const file = vault.getFile('A/B/y.md')!;
    events.length = 0;

    await vault.rename(folder, 'Z/A2');

    expect(events).toEqual([
      'create Z',
      'rename A -> Z/A2',
      'rename A/B -> Z/A2/B',
      'rename A/B/y.md -> Z/A2/B/y.md',
      'rename A/x.md -> Z/A2/x.md',
    ]);
    // Dieselben Objekte, neue Pfade: Plugins halten Dateien über das Umbenennen hinweg fest.
    expect(file.path).toBe('Z/A2/B/y.md');
    expect(vault.getFile('Z/A2/B/y.md')).toBe(file);
    expect(vault.getEntry('A')).toBeNull();
    expect(folder.parent).toBe(vault.getFolder('Z'));
    expect(await adapter.stat('Z/A2/B/y.md')).toMatchObject({ type: 'file' });
    await expect(vault.rename(vault.getFolder('Z')!, 'Z/A2/innen')).rejects.toThrow(/in sich/);
  });

  it('trashes folders with their content', async () => {
    const { vault, events, adapter } = await setup({ 'A/x.md': '', 'b.md': '' });
    const folder = vault.getFolder('A')!;
    events.length = 0;

    await vault.trash(folder);

    expect(events).toEqual(['delete A/x.md', 'delete A']);
    expect(adapter.trashed).toEqual(['A']);
    expect(vault.root.children.map((child) => child.path)).toEqual(['b.md']);
    await expect(vault.trash(folder)).rejects.toThrow(/nicht \(mehr\)/);
  });

  it('follows changes on disk and ignores its own writes', async () => {
    const { vault, events, adapter, tick } = await setup({ 'a.md': 'A' });
    const file = vault.getFile('a.md')!;
    await vault.modify(file, 'B');
    events.length = 0;

    // Der Watcher meldet den eigenen Schreibvorgang nach: kein zweites `modify`.
    await vault.applyChanges([{ type: 'update', path: 'a.md' }]);
    expect(events).toEqual([]);

    tick();
    await adapter.write('a.md', 'von außen');
    await adapter.write('Neu/c.md', 'C');
    await adapter.write('.obsidian/app.json', '{}');
    await vault.applyChanges([
      { type: 'update', path: 'a.md' },
      { type: 'create', path: 'Neu' },
      { type: 'create', path: '.obsidian/app.json' },
    ]);

    expect(events).toEqual(['modify a.md', 'create Neu', 'create Neu/c.md']);
    expect(await vault.cachedRead(file)).toBe('von außen');

    events.length = 0;
    await adapter.rename('Neu/c.md', 'd.md');
    await vault.applyChanges([
      { type: 'delete', path: 'Neu/c.md' },
      { type: 'create', path: 'd.md' },
      { type: 'delete', path: 'fehlt.md' },
    ]);
    expect(events).toEqual(['delete Neu/c.md', 'create d.md']);
  });

  it('does not duplicate an entry when the watcher reports a case-only rename', async () => {
    // Dateisystem ohne Unterscheidung von Groß- und Kleinschreibung (Windows, macOS): `stat`
    // findet `notiz.md` auch, nachdem die Datei `Notiz.md` heißt.
    class FoldingAdapter extends MemoryVaultAdapter {
      folding = false;
      override async stat(path: string) {
        if (!this.folding) return super.stat(path);
        const { files } = await this.list('/');
        const folded = files.find((known) => known.toLowerCase() === path.toLowerCase());
        return super.stat(folded ?? path);
      }
    }
    const adapter = new FoldingAdapter({ 'notiz.md': 'N' });
    const vault = new Vault(adapter, { name: 'Test' });
    await vault.load();
    const file = vault.getFile('notiz.md')!;

    await vault.rename(file, 'Notiz.md');
    adapter.folding = true;
    await vault.applyChanges([
      { type: 'delete', path: 'notiz.md' },
      { type: 'create', path: 'Notiz.md' },
    ]);

    expect(vault.getFile('Notiz.md')).toBe(file);
    expect(vault.getFile('notiz.md')).toBeFalsy();
    expect(vault.files()).toHaveLength(1);
  });

  it('serialises writes and watcher changes so nothing is reported twice', async () => {
    const { vault, events } = await setup();

    const created = vault.create('a.md', 'A');
    const synced = vault.applyChanges([{ type: 'create', path: 'a.md' }]);
    await Promise.all([created, synced]);

    expect(events).toEqual(['create a.md']);
  });

  it('keeps working after a failed operation', async () => {
    const { vault } = await setup({ 'a.md': '' });

    await expect(vault.create('a.md', '')).rejects.toThrow();
    await expect(vault.create('b.md', 'B')).resolves.toBeInstanceOf(VaultFile);
  });
});
