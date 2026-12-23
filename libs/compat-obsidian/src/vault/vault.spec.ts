// @vitest-environment jsdom
import {
  MemoryVaultAdapter,
  Workbench,
  Workspace as WorkspaceRuntime,
  ViewRegistry,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { createObsidianModule } from '../obsidian-module';
import { FileSystemAdapter } from './data-adapter';
import { TFile, TFolder } from './files';
import { Vault } from './vault';

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter({
    'Start.md': '---\ntags: [projekt]\n---\nSiehe [[Ziel]] und [[Fehlt]] #idee',
    'Ordner/Ziel.md': '# Ziel',
    'Ordner/Bild.png': 'png',
    '.obsidian/app.json': '{}',
    ...files,
  });
  const model = new VaultModel(adapter, { name: 'Test' });
  await model.load();
  const index = new MetadataIndex(model, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await index.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: new ViewRegistry(),
  });
  const app = new App(workbench, {
    vault: model,
    metadataCache: index,
    workspace: runtime,
    basePath: '/home/nutzer/Test',
  });
  return { adapter, model, index, app, workbench, vault: app.vault };
}

describe('TFile and TFolder', () => {
  it('wrap each entry exactly once and follow renames', async () => {
    const { vault } = await setup();
    const file = vault.getAbstractFileByPath('Ordner/Ziel.md');
    expect(file).toBeInstanceOf(TFile);
    expect(vault.getFileByPath('Ordner/Ziel.md')).toBe(file);
    expect(vault.getMarkdownFiles()).toContain(file);

    const target = file as TFile;
    expect(target.basename).toBe('Ziel');
    expect(target.extension).toBe('md');
    expect(target.vault).toBe(vault);
    expect(target.parent).toBe(vault.getFolderByPath('Ordner'));
    expect(target.stat.size).toBeGreaterThan(0);

    await vault.rename(target, 'Neu/Ziel 2.md');
    expect(target.path).toBe('Neu/Ziel 2.md');
    expect(target.basename).toBe('Ziel 2');
    expect(target.parent?.path).toBe('Neu');
  });

  it('expose the folder tree from the root', async () => {
    const { vault } = await setup();
    const root = vault.getRoot();
    expect(root).toBeInstanceOf(TFolder);
    expect(root.isRoot()).toBe(true);
    expect(root.path).toBe('/');
    const folder = vault.getFolderByPath('Ordner');
    expect(folder?.isRoot()).toBe(false);
    expect(folder?.children.map((child) => child.name).sort()).toEqual(['Bild.png', 'Ziel.md']);

    const visited: string[] = [];
    Vault.recurseChildren(root, (file) => visited.push(file.path));
    expect(visited[0]).toBe('/');
    expect(visited.indexOf('Ordner')).toBeLessThan(visited.indexOf('Ordner/Ziel.md'));
    expect(visited).toHaveLength(vault.getAllLoadedFiles().length);
  });

  it('keeps hidden configuration out of the model', async () => {
    const { vault } = await setup();
    expect(vault.getAbstractFileByPath('.obsidian/app.json')).toBeNull();
    expect(vault.getAllFolders().map((folder) => folder.path)).toEqual(['Ordner']);
    expect(vault.getAllFolders(true)[0]).toBe(vault.getRoot());
  });
});

describe('Vault', () => {
  it('reports name, config folder and adapter', async () => {
    const { vault } = await setup();
    expect(vault.getName()).toBe('Test');
    expect(vault.configDir).toBe('.obsidian');
    expect(vault.adapter).toBeInstanceOf(FileSystemAdapter);
    expect(vault.adapter.getBasePath()).toBe('/home/nutzer/Test');
    expect(vault.adapter.getFullPath('a/b.md')).toBe('/home/nutzer/Test/a/b.md');
  });

  it('creates, reads, changes and copies files', async () => {
    const { vault } = await setup();
    const file = await vault.create('Neu/Notiz.md', 'eins');
    expect(file).toBe(vault.getFileByPath('Neu/Notiz.md'));
    await vault.append(file, ' zwei');
    expect(await vault.read(file)).toBe('eins zwei');
    expect(await vault.process(file, (text) => text.toUpperCase())).toBe('EINS ZWEI');
    expect(await vault.cachedRead(file)).toBe('EINS ZWEI');

    const folder = await vault.createFolder('Kopie');
    expect(folder).toBeInstanceOf(TFolder);
    const copy = await vault.copy(file, 'Kopie/Notiz.md');
    expect(copy).toBeInstanceOf(TFile);
    expect(await vault.read(copy)).toBe('EINS ZWEI');
    await expect(vault.create('Neu/Notiz.md', '')).rejects.toThrow(/already exists/);
  });

  it('nennt auch eine Datei vorhanden, die nur auf der Festplatte steht', async () => {
    const { adapter, vault } = await setup();
    await adapter.write('Eben.md', 'x');
    await expect(vault.create('Eben.md', '')).rejects.toThrow(/already exists/);
    expect(await adapter.read('Eben.md')).toBe('x');
  });

  it('copies folders with their content', async () => {
    const { vault } = await setup();
    const copy = await vault.copy(vault.getFolderByPath('Ordner')!, 'Ordner 2');
    expect(copy.children.map((child) => child.path).sort()).toEqual([
      'Ordner 2/Bild.png',
      'Ordner 2/Ziel.md',
    ]);
  });

  it('forwards model events with wrapped files', async () => {
    const { vault } = await setup();
    const created = vi.fn();
    const renamed = vi.fn();
    const deleted = vi.fn();
    vault.on('create', created);
    vault.on('rename', renamed);
    vault.on('delete', deleted);

    const file = await vault.create('Neu.md', '');
    expect(created).toHaveBeenCalledWith(file);
    await vault.rename(file, 'Umbenannt.md');
    expect(renamed).toHaveBeenCalledWith(file, 'Neu.md');
    await vault.delete(file);
    expect(deleted).toHaveBeenCalledWith(file);
    expect(vault.getFileByPath('Umbenannt.md')).toBeNull();
  });

  it('never deletes for good: delete and remove move to the system trash', async () => {
    const { adapter, vault } = await setup();
    await vault.delete(vault.getFileByPath('Start.md')!);
    await vault.adapter.remove('Ordner/Bild.png');
    expect(adapter.trashed).toEqual(['Start.md', 'Ordner/Bild.png']);
  });

  it('moves to the local trash folder on request', async () => {
    const { adapter, vault } = await setup({ '.trash/Start.md': 'alt' });
    await vault.trash(vault.getFileByPath('Start.md')!, false);
    expect(vault.getFileByPath('Start.md')).toBeNull();
    expect(await adapter.read('.trash/Start 1.md')).toContain('Siehe');
  });

  it('rejects files that do not come from Mycel', async () => {
    const { vault } = await setup();
    await expect(vault.read(new TFile())).rejects.toThrow(/Unbekannte Datei/);
  });
});

describe('FileSystemAdapter', () => {
  it('reads and writes hidden files beside the model', async () => {
    const { vault } = await setup();
    const { adapter } = vault;
    expect(await adapter.exists('.obsidian/app.json')).toBe(true);
    expect(await adapter.exists('.obsidian/fehlt.json')).toBe(false);
    await adapter.write('.obsidian/plugins/x/data.json', '{}');
    await adapter.append('.obsidian/plugins/x/data.json', '\n');
    expect(await adapter.read('.obsidian/plugins/x/data.json')).toBe('{}\n');
    expect((await adapter.stat('.obsidian/app.json'))?.type).toBe('file');
    expect((await adapter.list('.obsidian')).folders).toEqual(['.obsidian/plugins']);
    await adapter.copy('.obsidian/app.json', '.obsidian/app-kopie.json');
    await expect(adapter.copy('.obsidian/app.json', '.obsidian/app-kopie.json')).rejects.toThrow();
    await expect(adapter.rmdir('.obsidian/plugins', false)).rejects.toThrow(/nicht leer/);
  });

  it('gleicht das Modell nach jeder Änderung sofort ab, ohne Watcher', async () => {
    const { vault } = await setup();
    const { adapter } = vault;
    await adapter.write('Liste.md', 'a');
    const file = vault.getFileByPath('Liste.md');
    expect(file).toBeInstanceOf(TFile);
    await adapter.append('Liste.md', 'b');
    expect(await vault.cachedRead(file!)).toBe('ab');
    await adapter.rename('Liste.md', 'Ordner/Liste.md');
    expect(vault.getFileByPath('Liste.md')).toBeNull();
    expect(vault.getFileByPath('Ordner/Liste.md')).toBeInstanceOf(TFile);
    await adapter.remove('Ordner/Liste.md');
    expect(vault.getFileByPath('Ordner/Liste.md')).toBeNull();
  });

  it('reports missing resource paths as unsupported', async () => {
    const { vault } = await setup();
    expect(() => vault.getResourcePath(vault.getFileByPath('Ordner/Bild.png')!)).toThrow(
      /getResourcePath/,
    );
  });
});

describe('MetadataCache', () => {
  it('maps the index onto wrapped files', async () => {
    const { app, vault } = await setup();
    const { metadataCache } = app;
    const start = vault.getFileByPath('Start.md')!;
    expect(metadataCache.getFileCache(start)?.links?.map((link) => link.link)).toEqual([
      'Ziel',
      'Fehlt',
    ]);
    expect(metadataCache.getCache('Start.md')).toBe(metadataCache.getFileCache(start));
    expect(metadataCache.getFirstLinkpathDest('Ziel', 'Start.md')).toBe(
      vault.getFileByPath('Ordner/Ziel.md'),
    );
    expect(metadataCache.resolvedLinks['Start.md']).toEqual({ 'Ordner/Ziel.md': 1 });
    expect(metadataCache.unresolvedLinks['Start.md']).toEqual({ Fehlt: 1 });
    expect(metadataCache.fileToLinktext(vault.getFileByPath('Ordner/Ziel.md')!, '')).toBe('Ziel');
    expect(metadataCache.getTags()).toEqual({ '#projekt': 1, '#idee': 1 });
    expect(metadataCache.getCachedFiles()).toContain('Start.md');
  });

  it('derives property types from the frontmatter and keeps assigned ones', async () => {
    const { app } = await setup({
      'Aufgabe.md': '---\nPriorität: 2\nfällig: 2026-12-24\nerledigt: false\n---\nText',
      'Andere.md': '---\npriorität: 1\n---\n',
    });
    const types = app.metadataTypeManager;
    expect(types.getAllProperties()).toMatchObject({
      tags: { type: 'tags', count: 1 },
      priorität: { type: 'number', count: 2 },
      fällig: { type: 'date' },
      erledigt: { type: 'checkbox' },
    });
    types.setType('fällig', 'datetime');
    types.setType('neu', 'text');
    expect(types.getPropertyInfo('Fällig')?.type).toBe('datetime');
    expect(types.getAllProperties()['neu']).toEqual({ name: 'neu', type: 'text', count: 0 });
  });

  it('lists backlinks per source in the shape plugins read', async () => {
    const { app, vault } = await setup();
    const backlinks = app.metadataCache.getBacklinksForFile(vault.getFileByPath('Ordner/Ziel.md')!);
    expect(backlinks.keys()).toEqual(['Start.md']);
    expect(backlinks.get('Start.md')?.map((reference) => reference.original)).toEqual(['[[Ziel]]']);
    expect([...backlinks.data.keys()]).toEqual(['Start.md']);
    expect(backlinks.get('Fehlt.md')).toBeNull();
  });

  it('forwards index events with wrapped files', async () => {
    const { app, index, vault } = await setup();
    const changed = vi.fn();
    const resolved = vi.fn();
    app.metadataCache.on('changed', changed);
    app.metadataCache.on('resolved', resolved);
    const file = await vault.create('Neu.md', '[[Start]]');
    await index.whenIdle();
    expect(changed).toHaveBeenCalledWith(file, '[[Start]]', expect.objectContaining({}));
    expect(resolved).toHaveBeenCalled();
  });
});

describe('FileManager', () => {
  it('rewrites frontmatter in place', async () => {
    const { app, vault } = await setup();
    const file = vault.getFileByPath('Start.md')!;
    await app.fileManager.processFrontMatter(file, (frontmatter) => {
      frontmatter['status'] = 'fertig';
    });
    expect(await vault.read(file)).toBe(
      '---\ntags:\n  - projekt\nstatus: fertig\n---\nSiehe [[Ziel]] und [[Fehlt]] #idee',
    );
  });

  it('leaves the file alone when the callback throws', async () => {
    const { app, vault } = await setup();
    const file = vault.getFileByPath('Start.md')!;
    const before = await vault.read(file);
    await expect(
      app.fileManager.processFrontMatter(file, () => {
        throw new Error('nein');
      }),
    ).rejects.toThrow('nein');
    expect(await vault.read(file)).toBe(before);
  });

  it('generates wiki links and free attachment paths', async () => {
    const { app, vault } = await setup({ 'Bild.png': 'x', 'Bild 1.png': 'x' });
    const target = vault.getFileByPath('Ordner/Ziel.md')!;
    expect(app.fileManager.generateMarkdownLink(target, 'Start.md')).toBe('[[Ziel]]');
    expect(app.fileManager.generateMarkdownLink(target, 'Start.md', '#Teil', 'Text')).toBe(
      '[[Ziel#Teil|Text]]',
    );
    expect(await app.fileManager.getAvailablePathForAttachment('Bild.png')).toBe('Bild 2.png');
    expect(app.fileManager.getNewFileParent('Start.md')).toBe(vault.getRoot());
  });

  it('renames and trashes through the vault', async () => {
    const { adapter, app, vault } = await setup();
    const file = vault.getFileByPath('Start.md')!;
    await app.fileManager.renameFile(file, 'Archiv/Start.md');
    expect(vault.getFileByPath('Archiv/Start.md')).toBe(file);
    await app.fileManager.trashFile(file);
    expect(adapter.trashed).toEqual(['Archiv/Start.md']);
  });
});

describe('fileManager.renameFile', () => {
  it('moves links along, like the file explorer', async () => {
    const { app, vault, model } = await setup({
      'Ordner/Ziel.md': '# Ziel',
      'Start.md': 'Siehe [[Ordner/Ziel]] und [[Ziel|Alias]].',
      'Anderes/Weg.md': 'Nichts zu sehen',
    });
    await app.fileManager.renameFile(vault.getFileByPath('Ordner/Ziel.md')!, 'Neu/Ort/Ziel.md');
    expect(vault.getFileByPath('Neu/Ort/Ziel.md')).not.toBeNull();
    // `[[Ziel]]` trifft weiter dieselbe Notiz, nur der Pfad-Link muss folgen.
    expect(await model.read(model.getFile('Start.md')!)).toBe(
      'Siehe [[Neu/Ort/Ziel]] und [[Ziel|Alias]].',
    );
  });

  it('leaves links alone when alwaysUpdateLinks is switched off', async () => {
    const { app, vault, model, workbench } = await setup({
      'Start.md': 'Siehe [[Ordner/Ziel]].',
      '.obsidian/app.json': '{"alwaysUpdateLinks": false}',
    });
    await workbench.config.load();
    await app.fileManager.renameFile(vault.getFileByPath('Ordner/Ziel.md')!, 'Ziel.md');
    expect(await model.read(model.getFile('Start.md')!)).toBe('Siehe [[Ordner/Ziel]].');
  });

  it('also accepts a rename that only changes the case', async () => {
    const { app, vault } = await setup();
    const file = vault.getFileByPath('Start.md')!;
    await app.fileManager.renameFile(file, 'START.md');
    expect(file.path).toBe('START.md');
  });
});

describe('App', () => {
  it('funktioniert auch hinter einem Proxy (Kanban)', async () => {
    const { app } = await setup();
    const proxied = new Proxy(app, {
      get: (target, key, receiver) => Reflect.get(target, key, receiver) as unknown,
    });
    expect(proxied.vault).toBe(app.vault);
    expect(proxied.workspace).toBe(app.workspace);
    expect(proxied.commands).toBe(app.commands);
    expect(proxied.keymap).toBe(app.keymap);
  });

  it('returns the same wrappers on every access', async () => {
    const { app } = await setup();
    expect(app.vault).toBe(app.vault);
    expect(app.metadataCache).toBe(app.metadataCache);
    expect(app.workspace).toBe(app.workspace);
    expect(app.fileManager).toBe(app.fileManager);
  });

  it('explains missing services instead of failing silently', () => {
    const workbench = new Workbench({
      document,
      vault: new MemoryVaultAdapter(),
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
    });
    expect(() => new App(workbench).vault).toThrow(/geöffneten Vault/);
  });

  it('keeps local storage per vault', async () => {
    const { app } = await setup();
    app.saveLocalStorage('zahl', { wert: 1 });
    expect(app.loadLocalStorage('zahl')).toEqual({ wert: 1 });
    expect(localStorage.getItem('mycel:Test:zahl')).toBe('{"wert":1}');
    app.saveLocalStorage('zahl', null);
    expect(app.loadLocalStorage('zahl')).toBeNull();
  });

  it('exports the new classes through the obsidian module', () => {
    const module = createObsidianModule() as Record<string, unknown>;
    for (const name of ['TFile', 'TFolder', 'Vault', 'MetadataCache', 'FileManager', 'Platform']) {
      expect(module[name], name).toBeDefined();
    }
    expect((module['parseYaml'] as (text: string) => unknown)('a: 1')).toEqual({ a: 1 });
  });
});
