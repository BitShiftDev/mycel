// @vitest-environment jsdom
import { Menu as MenuView, MemoryVaultAdapter, Properties, Workbench } from '@mycel/api-v2';
import { Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import { MetadataCache, Vault, VaultConfig, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Menu } from '../ui/menu';
import { ItemView } from '../workspace/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { App } from './app';
import { Plugin } from './plugin';
import { protocolHandler } from './protocol-handlers';

class TestPlugin extends Plugin {}

class TestView extends ItemView {
  getViewType(): string {
    return 'test-view';
  }
  getDisplayText(): string {
    return 'Test';
  }
}

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({
    'Ordner/Quelle.md': '',
    'Unbenannt.md': '',
  });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const config = new VaultConfig(adapter);
  await config.load();
  const properties = new Properties({ config, metadataCache });
  workbench.provideProperties(properties);
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault, metadataCache, workspace, basePath: '/vaults/test' });
  const plugin = new TestPlugin(app, {
    id: 'test',
    name: 'Test',
    author: '',
    version: '1.0.0',
    minAppVersion: '1.16.0',
    description: '',
  });
  plugin.load();
  return { app, plugin, properties };
}

describe('API 1.16', () => {
  it('legt mit createNewNote Notizen am Ablageort an, mit Zähler und Ordnern', async () => {
    const { app } = await setup();
    const files = app.fileManager;
    expect((await files.createNewNote()).path).toBe('Unbenannt 1.md');
    expect((await files.createNewNote({ name: 'Neu/Unter/Plan' })).path).toBe('Neu/Unter/Plan.md');
    expect((await files.createNewNote({ name: 'Brett.canvas' })).path).toBe('Brett.canvas');
    expect((await files.createNewNote({ name: 'Fassung 1.2' })).path).toBe('Fassung 1.2.md');
    const parent = app.vault.getFolderByPath('Ordner')!;
    expect((await files.createNewNote({ parent, name: 'A' })).path).toBe('Ordner/A.md');
  });

  it('folgt beim Ablageort der Einstellung aus app.json', async () => {
    const { app } = await setup();
    const getConfig = vi.spyOn(app.vault, 'getConfig').mockReturnValue('current');
    const note = await app.fileManager.createNewNote({ sourcePath: 'Ordner/Quelle.md' });
    expect(note.path).toBe('Ordner/Unbenannt.md');

    getConfig.mockImplementation((key) => (key === 'newFileLocation' ? 'folder' : 'Ordner'));
    expect(app.fileManager.getNewFileParent('').path).toBe('Ordner');
    getConfig.mockImplementation((key) => (key === 'newFileLocation' ? 'folder' : 'Fehlt'));
    expect(app.fileManager.getNewFileParent('').isRoot()).toBe(true);
  });

  it('legt Eigenschaftstypen fest, solange das Plugin geladen ist', async () => {
    const { app, plugin, properties } = await setup();
    plugin.registerPropertyType('Frist', 'date');
    expect(app.metadataTypeManager.getAssignedType('frist')).toBe('date');
    expect(properties.canChangeType('FRIST')).toBe(false);
    plugin.unload();
    expect(properties.assignedType('frist')).toBeNull();
    expect(properties.canChangeType('frist')).toBe(true);
  });

  it('hängt mit property-menu Einträge an das Menü einer Eigenschaft', async () => {
    const { app, properties } = await setup();
    const listener = vi.fn((menu: Menu) => menu.addItem((item) => item.setTitle('Vom Plugin')));
    app.workspace.on('property-menu', listener as never);
    const view = new MenuView();
    properties.contributeMenu(view, ['frist'], 'property-editor');
    view.showAtPosition({ x: 0, y: 0 }, document);
    expect(listener).toHaveBeenCalledWith(expect.anything(), ['frist'], 'property-editor');
    expect(document.querySelector('.menu')?.textContent).toContain('Vom Plugin');
    view.hide();
  });
});

describe('Dateizugriff für Plugins', () => {
  it('meldet fehlende Einträge mit dem Code ENOENT', async () => {
    const { app } = await setup();
    const { adapter } = app.vault;
    await expect(adapter.read('fehlt.md')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(adapter.rmdir('.obsidian/fehlt', true)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(adapter.remove('fehlt.md')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('legt versteckte Ordner und Dateien am Vault-Modell vorbei an', async () => {
    const { app } = await setup();
    const { vault } = app;
    const folder = await vault.createFolder('.daten');
    expect(folder.path).toBe('.daten');
    const file = await vault.create('.daten/a.md', 'Inhalt');
    expect(file.path).toBe('.daten/a.md');
    expect(file.parent?.path).toBe('.daten');
    await expect(vault.adapter.read('.daten/a.md')).resolves.toBe('Inhalt');
    expect(vault.getAbstractFileByPath('.daten/a.md')).toBeNull();
    await expect(vault.createFolder('.daten')).rejects.toThrow('existiert bereits');
  });
});

describe('Weitere Interna', () => {
  it('gibt Views einen titleEl und dem Workspace die Protokoll-Handler', async () => {
    const { app, plugin } = await setup();
    let view: TestView | null = null;
    plugin.registerView('test-view', (leaf: WorkspaceLeaf) => (view = new TestView(leaf)));
    await app.workspace.getLeaf().setViewState({ type: 'test-view' });
    expect(view!.titleEl.className).toBe('view-header-title');

    plugin.registerObsidianProtocolHandler('ding', () => undefined);
    expect(app.workspace.protocolHandlers.has('ding')).toBe(true);
    expect(protocolHandler(app, 'ding')).toBeDefined();
  });
});
