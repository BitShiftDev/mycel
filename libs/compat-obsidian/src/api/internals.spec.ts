// @vitest-environment jsdom
import {
  MarkdownRenderService,
  MemoryVaultAdapter,
  Scope,
  SEARCH_VIEW_TYPE,
  SettingsModal,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache, SavedWorkspaces, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createObsidianModule } from '../obsidian-module';
import { SecretComponent } from '../ui/secret-component';
import { PluginSettingTab } from '../ui/setting-tab';
import {
  FileSystemAdapter,
  fileUrlOf,
  provideLocalFiles,
  provideNodeModules,
} from '../vault/data-adapter';
import { App } from './app';
import type { Tasks } from './tasks';
import { Component, loadComponentAsync } from './component';
import { MarkdownPreviewRenderer, MarkdownRenderer } from './markdown';
import { Plugin } from './plugin';

class TestPlugin extends Plugin {}

class TestTab extends PluginSettingTab {
  shown = 0;
  override display(): void {
    this.shown++;
  }
}

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({
    'Notiz.md': '---\nfertig: true\n---\n',
    'Ordner/Bild 1.png': '',
    'Bild.png': '',
  });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const ribbonEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl,
    statusBarEl: document.createElement('div'),
  });
  workbench.provideMarkdownRenderer(
    new MarkdownRenderService({ vault, metadataCache, postProcessors: workbench.postProcessors }),
  );
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault, metadataCache, workspace, basePath: '/vaults/test' });
  const plugin = new TestPlugin(app, {
    id: 'test',
    name: 'Smart Test',
    author: '',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    description: '',
  });
  plugin.load();
  return { app, workbench, plugin, ribbonEl };
}

describe('Interna für Plugins (Stufe 3)', () => {
  it('rendert Markdown ohne Abschnitts-Hüllen, auch hinter vorhandenem Inhalt', async () => {
    const { app, plugin } = await setup();
    const lines: number[] = [];
    plugin.registerMarkdownPostProcessor((el, ctx) => {
      const info = ctx.getSectionInfo(el);
      if (info) lines.push(info.lineStart);
    });
    const el = document.createElement('div');
    el.append(document.createElement('span'));
    await MarkdownRenderer.render(app, 'Erster\n\n> Zitat', el, 'Notiz.md', new Component());
    expect([...el.children].map((child) => child.tagName)).toEqual(['SPAN', 'P', 'BLOCKQUOTE']);
    expect(lines).toEqual([0, 2]);
  });

  it('zeigt angemeldete Codeblock-Sprachen', async () => {
    const { plugin } = await setup();
    plugin.registerMarkdownCodeBlockProcessor('Eigene', () => {});
    expect('eigene' in MarkdownPreviewRenderer.codeBlockPostProcessors).toBe(true);
    plugin.unload();
    expect('eigene' in MarkdownPreviewRenderer.codeBlockPostProcessors).toBe(false);
  });

  it('beantwortet appId, Kürzel, View-Typen und Vault-Werte', async () => {
    const { app, workbench } = await setup();
    expect(app.appId).toMatch(/^[0-9a-f]{16}$/);
    // Ohne Vault eine andere Kennung als mit.
    expect(new App(workbench).appId).not.toBe(app.appId);
    workbench.commands.register({
      id: 'a',
      name: 'A',
      hotkeys: [{ modifiers: ['Mod'], key: 'k' }],
      run: () => {},
    });
    expect(app.hotkeyManager.getDefaultHotkeys('a')).toEqual([{ modifiers: ['Mod'], key: 'k' }]);
    app.hotkeyManager.addDefaultHotkeys('b', [{ modifiers: ['Shift'], key: 'x' }]);
    expect(app.hotkeyManager.printHotkeyForCommand('b')).toMatch(/^(Umschalt\+X|⇧X)$/);
    expect(app.keymap.getRootScope()).toBe(app.scope);

    workbench.views.register('bild', () => {
      throw new Error('ungenutzt');
    });
    workbench.views.registerExtensions(['png'], 'bild');
    expect(app.viewRegistry.typeByExtension['png']).toBe('bild');
    expect(Object.keys(app.viewRegistry.viewByType)).toContain('bild');

    expect(app.vault.config['vimMode']).toBe(false);
    expect(app.vault.getAvailablePath('bild', 'png')).toBe('bild 1.png');
    expect(app.vault.getAbstractFileByPathInsensitive('NOTIZ.md')?.path).toBe('Notiz.md');
    const note = await app.fileManager.createNewMarkdownFile(app.vault.getRoot(), 'notiz');
    expect(note.path).toBe('notiz 1.md');
    expect(app.metadataTypeManager.getTypeInfo({ key: 'fertig', value: true }).inferred.type).toBe(
      'checkbox',
    );
    expect(app.metadataTypeManager.registeredTypeWidgets['unknown']?.name()).toBe('Unbekannt');
    const data = new TextEncoder().encode('# Titel').buffer;
    expect((await app.metadataCache.computeFileMetadataAsync(data)).headings?.[0]?.heading).toBe(
      'Titel',
    );
  });

  it('öffnet die Einstellungen beim Tab eines Plugins', async () => {
    const { app, workbench, plugin } = await setup();
    const modal = new SettingsModal(workbench);
    workbench.provideSettingsDialog(modal);
    const tab = new TestTab(app, plugin);
    expect((tab as unknown as { name: string }).name).toBe('Smart Test');
    plugin.addSettingTab(tab);
    tab.update();
    expect(tab.shown).toBe(0);
    app.setting.openTabById('test');
    expect(app.setting.activeTab).toBe(tab);
    expect(app.setting.pluginTabs).toEqual([tab]);
    tab.update();
    expect(tab.shown).toBe(2);
    app.setting.close();
    plugin.unload();
    expect(app.setting.pluginTabs).toEqual([]);
  });

  it('nimmt Tastenbereiche ohne Modifikatoren und gibt sie unter keys heraus', () => {
    const scope = new Scope();
    const handler = scope.register(undefined as unknown as null, 'Escape', () => false);
    expect(handler.modifiers).toBeNull();
    expect(scope.keys).toEqual([handler]);
  });

  it('hat Ribbon, Hover-Quellen und Kern-Plugins mit Ereignissen', async () => {
    const { app, workbench, plugin, ribbonEl } = await setup();
    const button = plugin.addRibbonIcon('star', 'Stern', () => {});
    expect(app.workspace.leftRibbon.ribbonItemsEl).toBe(ribbonEl);
    expect(app.workspace.leftRibbon.items).toEqual([
      { id: 'Stern', title: 'Stern', hidden: false, buttonEl: button },
    ]);
    app.workspace.registerHoverLinkSource('x', { display: 'X', defaultMod: true });
    app.workspace.unregisterHoverLinkSource('x');
    expect(workbench.hoverLinks.getSource('x')).toBeNull();
    const preview = app.internalPlugins.getPluginById('page-preview');
    await preview?.disable();
    expect(preview?.enabled).toBe(true);
    const files = preview?.instance as unknown as { on(name: string, cb: () => void): unknown };
    expect(files.on('changed', () => {})).toBeDefined();
  });

  it('nimmt mehrere Einstellungs-Tabs eines Plugins an', async () => {
    const { app, workbench, plugin } = await setup();
    plugin.addSettingTab(new TestTab(app, plugin));
    plugin.addSettingTab(new TestTab(app, plugin));
    expect(workbench.settingTabs.list().map((tab) => tab.id)).toEqual(['test', 'test:2']);
    expect(app.statusBar.containerEl).toBe(workbench.statusBarContainerEl);
    const sync = app.internalPlugins.getPluginById('sync')?.instance;
    expect((sync as unknown as { syncStatus: string }).syncStatus).toBe('');
    // Hover Editor holt sich die Klasse der Graph-Physik, um `onNodeHover` einzuwickeln.
    const graph = app.internalPlugins.plugins['graph']!.views as unknown as {
      localgraph(leaf: unknown): { engine: { constructor: { prototype: object } }; renderer: null };
    };
    const engine = graph.localgraph({}).engine;
    expect(typeof (engine.constructor.prototype as { onNodeHover: unknown }).onNodeHover).toBe(
      'function',
    );
    expect(graph.localgraph({}).renderer).toBeNull();
    // Hover Editor wickelt außerdem den Schnellwechsler und die Seitenvorschau ein.
    const switcher = app.internalPlugins.getPluginById('switcher')!.instance as unknown as {
      QuickSwitcherModal: { prototype: { open: unknown } };
    };
    expect(typeof switcher.QuickSwitcherModal.prototype.open).toBe('function');
    const preview = app.internalPlugins.getPluginById('page-preview')!.instance;
    const previewProto = Object.getPrototypeOf(preview) as Record<string, unknown>;
    expect(typeof previewProto['onHoverLink']).toBe('function');
    expect(typeof previewProto['onLinkHover']).toBe('function');
    // make.md fragt `internalPlugins.config.sync`; die Tabelle deckt jede bekannte ID ab.
    expect(app.internalPlugins.config['sync']).toBe(false);
    expect(app.internalPlugins.config['bookmarks']).toBe(true);
    plugin.unload();
    expect(workbench.settingTabs.list()).toEqual([]);
  });

  it('speichert Geheimnisse und meldet Änderungen', async () => {
    const { app } = await setup();
    const changed = vi.fn();
    app.secretStorage.on('change', changed);
    app.secretStorage.setSecret('api-key', 'x');
    expect(app.secretStorage.getSecret('api-key')).toBe('x');
    expect(app.secretStorage.getSecret('fehlt')).toBeNull();
    expect(app.secretStorage.listSecrets()).toEqual(['api-key']);
    expect(() => app.secretStorage.setSecret('Groß', 'x')).toThrow('Ungültige ID');
    app.secretStorage.deleteSecret('api-key');
    expect(changed.mock.calls).toEqual([['api-key'], ['api-key']]);
  });

  it('legt in der SecretComponent neue Geheimnisse an', async () => {
    const { app } = await setup();
    const el = document.body.appendChild(document.createElement('div'));
    const chosen = vi.fn();
    new SecretComponent(app, el).setValue('alt').onChange(chosen);
    expect(el.querySelector('select')?.selectedOptions[0]?.text).toBe(
      'alt (fehlt auf diesem Gerät)',
    );
    const [add, save] = el.querySelectorAll('button');
    add?.click();
    const [id, value] = el.querySelectorAll('input');
    id!.value = 'Nein';
    save?.click();
    expect(el.querySelector('.setting-item-error')?.textContent).toContain('a–z');
    id!.value = 'neu';
    value!.value = 'geheim';
    save?.click();
    expect(app.secretStorage.getSecret('neu')).toBe('geheim');
    expect(chosen).toHaveBeenCalledWith('neu');
    expect(value!.value).toBe('');
  });

  it('gibt SecretStorage und SecretComponent im Modul obsidian heraus', () => {
    const module = createObsidianModule() as Record<string, unknown>;
    expect(typeof module['SecretComponent']).toBe('function');
    expect(typeof module['SecretStorage']).toBe('function');
  });

  it('hat die Interna, in die Plugins aus dem Korpus eingreifen', async () => {
    const { app, plugin } = await setup();
    const bases = app.internalPlugins.getEnabledPluginById('bases');
    expect(
      (bases as unknown as { registrations: { table: { factory: unknown } } }).registrations.table
        .factory,
    ).toBeTypeOf('function');
    expect(plugin.registerBasesView('x', {})).toBe(false);
    expect(app.workspace.recentFileTracker.getRecentFiles({ maxCount: 1 })).toEqual([]);
    expect(() => app.metadataCache.resolveLinks('Notiz.md')).not.toThrow();
    const child = plugin.addChild(new Component());
    expect(plugin._children).toContain(child);
    expect(child._loaded).toBe(plugin._loaded);
    expect(app.getAccentColor()).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('schreibt _loaded auch, wenn eine Unterklasse das Feld selbst anlegt', async () => {
    // Wie Kanban: Ohne das öffnet es Boards nur als Markdown.
    class OwnField extends Component {
      constructor() {
        super();
        this._loaded = false;
      }
    }
    const child = new OwnField();
    child.load();
    expect(child._loaded).toBe(true);
    child.unload();
    expect(child._loaded).toBe(false);
    const awaited = new OwnField();
    await loadComponentAsync(awaited);
    expect(awaited._loaded).toBe(true);
  });

  it('ruft ein überschriebenes load() auch beim Warten auf onload() auf', async () => {
    // Wie die Seitenleiste von Advanced Tables.
    const calls: string[] = [];
    class OwnLoad extends Component {
      override load(): void {
        super.load();
        calls.push('gezeichnet');
      }
      override async onload(): Promise<void> {
        calls.push('onload');
        await Promise.resolve();
        calls.push('fertig');
      }
    }
    const view = new OwnLoad();
    await loadComponentAsync(view);
    expect(calls).toEqual(['onload', 'gezeichnet', 'fertig']);
    expect(view._loaded).toBe(true);
  });

  it('meldet am MetadataCache, dass der Index vollständig ist', async () => {
    const { app } = await setup();
    expect(app.metadataCache.initialized).toBe(true);
  });

  it('schlägt Dateien, Aliasse und fehlende Ziele als Links vor', async () => {
    const { app } = await setup();
    const file = app.vault.getFileByPath('Notiz.md')!;
    await app.vault.modify(file, '---\naliases: [Zettel]\n---\n[[Fehlt]]\n');
    await vi.waitFor(() => {
      const suggestions = app.metadataCache.getLinkSuggestions();
      expect(suggestions).toContainEqual({ file, path: 'Notiz.md', alias: 'Zettel' });
      expect(suggestions).toContainEqual({ file: null, path: 'Fehlt' });
    });
  });
});

it('nennt für eine Datei eine eigene Adresse, wie Excalidraw sie beim Export braucht', async () => {
  const { app } = await setup();
  const file = await app.vault.create('Zwei Wörter.md', '');
  expect(new URL(app.getObsidianUrl(file)).searchParams.get('file')).toBe('Zwei Wörter.md');
  expect(app.getObsidianUrl(file)).toMatch(/^mycel:\/\/open\?vault=/);
});

describe('Interna: System, Plattform und ausgeschlossene Dateien', () => {
  it('öffnet Dateien im Standardprogramm und Ordner im Dateimanager', async () => {
    const { app, workbench } = await setup();
    const opened: string[] = [];
    const shown: string[] = [];
    workbench.provideSystemShell({
      openWithDefaultApp: async (path) => void opened.push(path),
      showInFolder: async (path) => void shown.push(path),
    });
    await app.openWithDefaultApp('/Bild.png');
    await app.openWithDefaultApp('Ordner');
    await app.showInFolder('Notiz.md');
    expect(opened).toEqual(['Bild.png']);
    expect(shown).toEqual(['Ordner', 'Notiz.md']);
  });

  it('gibt Fehler des Main-Prozesses und fehlende Desktop-App an das Plugin zurück', async () => {
    const { app, workbench } = await setup();
    await expect(app.openWithDefaultApp('Bild.png')).rejects.toThrow('Desktop-App');
    await expect(app.showInFolder('Bild.png')).rejects.toThrow('Desktop-App');
    workbench.provideSystemShell({
      openWithDefaultApp: () => Promise.reject(new Error('ist ein Programm')),
      showInFolder: async () => undefined,
    });
    await expect(app.openWithDefaultApp('Bild.png')).rejects.toThrow('ist ein Programm');
  });

  it('läuft nie als Mobil-App', async () => {
    const { app } = await setup();
    expect(app.isMobile).toBe(false);
  });

  it('erkennt ausgeschlossene Dateien aus userIgnoreFilters', async () => {
    const { app, workbench } = await setup();
    expect(app.metadataCache.isUserIgnored('Ordner/Bild 1.png')).toBe(false);
    await workbench.vault.write(
      '.obsidian/app.json',
      JSON.stringify({ userIgnoreFilters: ['Ordner/', '/\\.png$/i', '/[kaputt/', 7] }),
    );
    await workbench.config.load();
    expect(app.metadataCache.isUserIgnored('Ordner/Notiz.md')).toBe(true);
    expect(app.metadataCache.isUserIgnored('Bild.PNG')).toBe(true);
    expect(app.metadataCache.isUserIgnored('Notiz.md')).toBe(false);
    expect(app.metadataCache.isUserIgnored('Ordnerlos/Notiz.md')).toBe(false);
  });

  it('löscht und benennt über den Dateibaum um, ohne Dateibaum direkt', async () => {
    const { app, workbench } = await setup();
    const note = app.vault.getFileByPath('Notiz.md')!;
    const calls: string[] = [];
    await expect(app.fileManager.promptForFileRename(note)).rejects.toThrow('nicht umbenennen');
    expect(await app.fileManager.promptForDeletion(app.vault.getFileByPath('Bild.png')!)).toBe(
      true,
    );
    expect(app.vault.getFileByPath('Bild.png')).toBeNull();
    workbench.provideFilePrompts({
      trash: async (path) => (calls.push(`weg:${path}`), true),
      rename: async (path) => (calls.push(`name:${path}`), true),
    });
    expect(await app.fileManager.promptForDeletion(note)).toBe(true);
    await app.fileManager.promptForFileRename(app.vault.getFolderByPath('Ordner')!);
    expect(calls).toEqual(['weg:Notiz.md', 'name:Ordner']);
  });

  it('nennt die file://-Adresse von Dateien im Vault, auch mit Sonderzeichen', async () => {
    const { app } = await setup();
    const adapter = app.vault.adapter as FileSystemAdapter;
    expect(adapter.getFilePath('Ordner/Bild 1.png')).toBe(
      'file:///vaults/test/Ordner/Bild%201.png',
    );
    expect(fileUrlOf('C:\\Notizen\\#1 ?.md')).toBe('file:///C:/Notizen/%231%20%3F.md');
  });

  it('liest und legt Dateien außerhalb des Vaults über das native fs an', async () => {
    await expect(FileSystemAdapter.readLocalFile('/x')).rejects.toThrow('Desktop-App');
    const made: string[] = [];
    provideLocalFiles(() => ({
      readFile: async () => new Uint8Array([1, 2, 3]).subarray(1),
      mkdir: async (path) => void made.push(path),
    }));
    try {
      expect([...new Uint8Array(await FileSystemAdapter.readLocalFile('/x'))]).toEqual([2, 3]);
      await FileSystemAdapter.mkdir('/a/b');
      expect(made).toEqual(['/a/b']);
    } finally {
      provideLocalFiles(null);
    }
  });

  it('bietet Tasks und WorkspaceRibbon am Modul an', () => {
    const module = createObsidianModule() as Record<string, unknown>;
    expect(typeof module['Tasks']).toBe('function');
    expect(typeof module['WorkspaceRibbon']).toBe('function');
    const tasks = new (module['Tasks'] as typeof Tasks)();
    expect(tasks.isEmpty()).toBe(true);
    tasks.addPromise(Promise.resolve(1));
    expect(tasks.isEmpty()).toBe(false);
  });

  it('lädt, speichert und löscht Arbeitsbereiche über die Hülle', async () => {
    const { app, workbench } = await setup();
    const { instance } = app.internalPlugins.plugins['workspaces']! as unknown as {
      instance: {
        workspaces: Record<string, unknown>;
        activeWorkspace: string;
        setActiveWorkspace(name: string): void;
        saveWorkspace(name: string): void;
        loadWorkspace(name: string): void;
        deleteWorkspace(name: string): void;
      };
    };
    expect(instance.workspaces).toEqual({});
    expect(instance.activeWorkspace).toBe('');
    expect(() => instance.loadWorkspace('fehlt')).not.toThrow();

    const store = new SavedWorkspaces(new MemoryVaultAdapter({}));
    const load = vi.fn();
    workbench.provideSavedWorkspaces({
      store,
      save: (name) => void store.save(name, { version: 1 }),
      load,
      remove: (name) => void store.delete(name),
    });
    instance.saveWorkspace('Schreiben');
    instance.saveWorkspace('Lesen');
    expect(Object.keys(instance.workspaces)).toEqual(['Lesen', 'Schreiben']);
    expect(instance.activeWorkspace).toBe('Lesen');
    instance.setActiveWorkspace('Schreiben');
    expect(instance.activeWorkspace).toBe('Schreiben');
    instance.loadWorkspace('Lesen');
    expect(load).toHaveBeenCalledExactlyOnceWith('Lesen');
    instance.deleteWorkspace('Lesen');
    expect(Object.keys(instance.workspaces)).toEqual(['Schreiben']);
  });

  it('öffnet die Suche mit einer Abfrage', async () => {
    const { app, workbench } = await setup();
    const queries: string[] = [];
    workbench.views.register(SEARCH_VIEW_TYPE, () => {
      const containerEl = document.createElement('div');
      return {
        containerEl,
        getViewType: () => SEARCH_VIEW_TYPE,
        getDisplayText: () => 'Suche',
        getIcon: () => 'search',
        getState: () => ({}),
        setState: async () => undefined,
        open: async () => undefined,
        close: async () => undefined,
        setQuery: (query: string) => void queries.push(query),
        focusInput: () => undefined,
      };
    });
    app.internalPlugins.getEnabledPluginById('global-search')?.openGlobalSearch?.('tag:#a');
    await vi.waitFor(() => expect(queries).toEqual(['tag:#a']));
  });

  it('antwortet für fehlende Kern-Plugins, ohne dass Plugins scheitern', async () => {
    const { app } = await setup();
    const instanceOf = (id: string) =>
      app.internalPlugins.getPluginById(id)!.instance as unknown as Record<string, never>;
    await expect((instanceOf('publish')['apiList'] as () => unknown)()).resolves.toEqual({
      files: [],
    });
    expect(instanceOf('sync')['syncing']).toBe(false);
    expect(instanceOf('page-preview')['overrides']).toEqual({});
    expect(() => (instanceOf('audio-recorder')['startRecording'] as () => unknown)()).toThrow(
      'Audioaufnahme',
    );
  });

  it('legt mit createAndOpenMarkdownFile eine Notiz an und öffnet sie', async () => {
    const { app } = await setup();
    const openFile = vi.fn(async () => undefined);
    vi.spyOn(app.workspace, 'getLeaf').mockReturnValue({ openFile } as never);
    const file = await app.fileManager.createAndOpenMarkdownFile(null, 'Neu', 'Text');
    expect(file.path).toBe('Neu.md');
    expect(openFile).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('gibt fs, fsPromises und path nur mit nativem require heraus', async () => {
    const { app } = await setup();
    const adapter = app.vault.adapter as FileSystemAdapter;
    provideNodeModules(null);
    expect([adapter.fs, adapter.fsPromises, adapter.path]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const promises = {};
    const modules: Record<string, unknown> = { fs: { promises }, path: { sep: '/' } };
    provideNodeModules((id) => modules[id]);
    expect(adapter.fsPromises).toBe(promises);
    expect(adapter.path).toBe(modules['path']);
    provideNodeModules(null);
  });

  it('gibt gerendertes Markdown auch an Objekte, die nur appendChild kennen', async () => {
    const { app } = await setup();
    const received: Element[] = [];
    // Wie Better Export PDF: nimmt den Behälter und bricht dann mit Absicht ab.
    const sink = {
      appendChild(el: Element) {
        received.push(...el.children);
        throw new Error('exit');
      },
    };
    await expect(
      MarkdownRenderer.render(app, 'Text', sink as unknown as HTMLElement, '', new Component()),
    ).rejects.toThrow('exit');
    expect(received.map((el) => el.textContent)).toEqual(['Text']);
  });

  it('setzt die Akzentfarbe und findet Einstellungen nach ID', async () => {
    const { app, workbench, plugin } = await setup();
    app.setAccentColor('#112233');
    await vi.waitFor(() => expect(app.getAccentColor()).toBe('#112233'));
    expect(app.setting.openTabById('test')).toBeNull();
    const tab = new TestTab(app, plugin);
    plugin.addSettingTab(tab);
    workbench.provideSettingsDialog({
      isOpen: false,
      activeTabId: null,
      open: () => undefined,
      openTab: () => undefined,
      close: () => undefined,
    } as never);
    expect(app.setting.openTabById('test')).toBe(tab);
  });
});
