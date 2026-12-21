// @vitest-environment jsdom
import {
  MarkdownRenderService,
  MemoryVaultAdapter,
  Scope,
  SettingsModal,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createObsidianModule } from '../obsidian-module';
import { SecretComponent } from '../ui/secret-component';
import { PluginSettingTab } from '../ui/setting-tab';
import { App } from './app';
import { Component } from './component';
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
