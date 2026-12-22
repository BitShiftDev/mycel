// @vitest-environment jsdom
/**
 * Lücken aus dem Smoke-Test über alle Community-Plugins (Dezember 2026): Interna und Teile der
 * öffentlichen API, an denen Plugins beim Laden oder Öffnen ihrer Views scheiterten.
 */
import {
  MemoryVaultAdapter,
  SettingsModal,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setContent, splitClasses } from '../dom/create-element';
import { PluginSettingTab } from '../ui/setting-tab';
import { App } from './app';
import { Platform } from './platform';
import { Plugin } from './plugin';
import { attachCommunityPlugins, type CommunityPluginSource } from './plugins';

class TestPlugin extends Plugin {}

class TestTab extends PluginSettingTab {
  override display(): void {}
}

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({ 'Notiz.md': '# Notiz\n' });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const appContainerEl = document.body.appendChild(document.createElement('div'));
  appContainerEl.className = 'app-container';
  const workspaceEl = appContainerEl.appendChild(document.createElement('div'));
  workspaceEl.className = 'workspace';
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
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
    minAppVersion: '1.0.0',
    description: '',
  });
  plugin.load();
  return { app, workbench, plugin, appContainerEl, workspaceEl };
}

function pluginSource(onChange: (listener: () => void) => void): CommunityPluginSource {
  return {
    restricted: false,
    manifests: () => [],
    enabledIds: () => [],
    loadedIds: () => [],
    getPlugin: () => undefined,
    setEnabled: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    onChange,
  };
}

describe('Lücken aus dem Smoke-Test', () => {
  it('meldet Änderungen an den Community-Plugins als changed an app.plugins', async () => {
    const { app, plugin } = await setup();
    let notify = () => {};
    attachCommunityPlugins(
      app,
      pluginSource((listener) => (notify = listener)),
    );
    const changed = vi.fn();
    plugin.registerEvent(app.plugins.on('changed', changed));
    notify();
    expect(changed).toHaveBeenCalledTimes(1);
    plugin.unload();
    notify();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('nimmt Listener an App und Kern-Plugins an', async () => {
    const { app } = await setup();
    const opened = vi.fn();
    app.on('window-open', opened);
    app.trigger('window-open', 'fenster');
    expect(opened).toHaveBeenCalledWith('fenster');
    expect(app.internalPlugins.on('change', () => {})).toBeDefined();
  });

  it('liefert den Vault-Pfad auch als adapter.basePath', async () => {
    const { app } = await setup();
    expect(app.vault.adapter.basePath).toBe('/vaults/test');
    expect(app.vault.adapter.basePath).toBe(app.vault.adapter.getBasePath());
  });

  it('setzt Werte mit setConfig für die Sitzung und meldet config-changed', async () => {
    const { app } = await setup();
    const changed = vi.fn();
    app.vault.on('config-changed', changed);
    expect(app.vault.getConfig('showUnsupportedFiles')).toBeUndefined();
    app.vault.setConfig('showUnsupportedFiles', true);
    expect(app.vault.getConfig('showUnsupportedFiles')).toBe(true);
    expect(changed).toHaveBeenCalledWith('showUnsupportedFiles');
    app.vault.setConfig('useMarkdownLinks', true);
    expect(app.vault.getConfig('useMarkdownLinks')).toBe(true);
    app.vault.setConfig('useMarkdownLinks', undefined);
    expect(app.vault.getConfig('useMarkdownLinks')).toBe(false);
  });

  it('hat an den großen Objekten den Rückverweis app, auch in eingewickelten Methoden', async () => {
    const { app } = await setup();
    for (const part of [
      app.workspace,
      app.vault,
      app.metadataCache,
      app.fileManager,
      app.commands,
      app.setting,
      app.plugins,
      app.internalPlugins,
    ]) {
      expect((part as unknown as { app: App }).app).toBe(app);
    }
    // So wickeln Plugins wie Key Promoter Befehle ein: `this` ist dann `app.commands`.
    const commands = app.commands as unknown as {
      app: App;
      executeCommandById(id: string): boolean;
    };
    const original = commands.executeCommandById;
    commands.executeCommandById = function (this: typeof commands, id: string) {
      return this.app === app && original.call(this, id);
    };
    expect(() => commands.executeCommandById('gibt-es-nicht')).not.toThrow();
    expect(Object.keys(app.workspace)).not.toContain('app');
  });

  it('zeigt alle Tabs der Einstellungen mit ID und öffnet sie', async () => {
    const { app, workbench, plugin } = await setup();
    workbench.provideSettingsDialog(new SettingsModal(workbench));
    const tab = new TestTab(app, plugin);
    plugin.addSettingTab(tab);
    const tabs = app.setting.settingTabs;
    expect(tabs).toContain(tab);
    expect(tabs.every((entry) => typeof (entry as { id?: unknown }).id === 'string')).toBe(true);
    app.setting.openTab(tab);
    expect(app.setting.lastTabId).toBe('test');
    app.setting.close();
  });

  it('gibt die großen Bereiche des Fensters und eine leere rechte Ribbon-Leiste', async () => {
    const { app, workbench, appContainerEl, workspaceEl } = await setup();
    expect(app.dom.appContainerEl).toBe(appContainerEl);
    expect(app.dom.workspaceEl).toBe(workspaceEl);
    expect(app.dom.statusBarEl).toBe(workbench.statusBarContainerEl);
    const ribbon = app.workspace.rightRibbon;
    expect(ribbon).toBe(app.workspace.rightRibbon);
    expect(ribbon.containerEl.classList.contains('side-dock-ribbon')).toBe(true);
    expect(ribbon.items).toEqual([]);
  });

  it('meldet onLayoutChange als layout-change', async () => {
    const { app } = await setup();
    const changed = vi.fn();
    app.workspace.on('layout-change', changed);
    app.workspace.onLayoutChange();
    expect(changed).toHaveBeenCalled();
  });

  it('legt mit createLeafInParent einen Tab in der Tab-Gruppe eines Tabs an', async () => {
    const { app } = await setup();
    const first = app.workspace.getLeaf(false);
    const parent = first.parent as unknown as Parameters<
      typeof app.workspace.createLeafInParent
    >[0];
    const second = app.workspace.createLeafInParent(parent, 1);
    expect(second.parent).toBe(first.parent);
    const children = (first.parent as unknown as { children: unknown[] }).children;
    expect(children.indexOf(second)).toBe(1);
  });

  it('sagt, ob ein Tab zu sehen ist', async () => {
    const { app } = await setup();
    const leaf = app.workspace.getLeaf(false);
    expect(typeof leaf.isVisible()).toBe('boolean');
    leaf.detach();
    expect(leaf.isVisible()).toBe(false);
  });

  it('läuft nicht im Kreis, wenn ein Listener von layout-change das Layout ändert', async () => {
    const { app } = await setup();
    vi.useFakeTimers();
    try {
      let running = 0;
      let calls = 0;
      app.workspace.on('layout-change', () => {
        expect(++running).toBe(1);
        // Wie eine Startseite: solange noch zu wenige Tabs da sind, einen weiteren öffnen.
        if (++calls < 4) app.workspace.getLeaf('tab');
        running--;
      });
      app.workspace.getLeaf('tab');
      expect(calls).toBe(1);
      vi.runAllTimers();
      expect(calls).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nimmt fehlende Pfade hin und liefert root, fileMap und Pfade zur Konfiguration', async () => {
    const { app } = await setup();
    const missing = undefined as unknown as string;
    expect(app.vault.getAbstractFileByPath(missing)).toBeNull();
    expect(app.vault.getFileByPath(missing)).toBeNull();
    expect(app.vault.getFolderByPath(missing)).toBeNull();
    expect(app.vault.root).toBe(app.vault.getRoot());
    expect(app.vault.fileMap['Notiz.md']).toBe(app.vault.getFileByPath('Notiz.md'));
    expect(app.vault.fileMap['Fehlt.md']).toBeUndefined();
    expect(Object.keys(app.vault.fileMap)).toContain('Notiz.md');
    expect(app.vault.getConfigFile('app')).toBe('.obsidian/app.json');
    expect(await app.vault.exists('Notiz.md')).toBe(true);
    expect(app.plugins.getPluginFolder()).toBe('.obsidian/plugins');
  });

  it('meldet vorhandene Dateien und Ordner mit dem Text, den Plugins suchen', async () => {
    const { app } = await setup();
    await app.vault.createFolder('Ordner');
    await expect(app.vault.createFolder('Ordner')).rejects.toThrow('already exists');
    await expect(app.vault.create('Notiz.md', '')).rejects.toThrow('already exists');
  });

  it('liest Dateien im Konfigurationsordner; eine fehlende ist null', async () => {
    const { app } = await setup();
    await app.vault.adapter.mkdir('.obsidian');
    await app.vault.adapter.write('.obsidian/app.json', '{"a":1}');
    expect(await app.vault.readConfigJson('app')).toEqual({ a: 1 });
    expect(await app.vault.readConfigJson('fehlt')).toBeNull();
  });

  it('gibt Tab-Gruppen eine feste Kennung und trennt Klassen in Listen', async () => {
    const { app } = await setup();
    const { id } = app.workspace.getLeaf(false).parent as unknown as { id: string };
    expect(id).toBeTruthy();
    expect(splitClasses(['a b', '', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('zählt Verweise und meldet einen fertigen Index', async () => {
    const { app } = await setup();
    await app.vault.create('Zwei.md', '[[Notiz]] und ![[Notiz]]');
    await vi.waitFor(() => {
      const paths: string[] = [];
      app.metadataCache.iterateReferences((path) => paths.push(path));
      expect(paths).toEqual(['Zwei.md', 'Zwei.md']);
    });
    const clean = vi.fn();
    app.metadataCache.onCleanCache(clean);
    expect(app.metadataCache.isCacheClean()).toBe(true);
    expect(clean).toHaveBeenCalledTimes(1);
  });

  it('nimmt Listener an Eigenschaftstypen an und liest Typen auch nach Namen', async () => {
    const { app } = await setup();
    expect(app.metadataTypeManager.on('changed', () => {})).toBeDefined();
    expect(app.metadataTypeManager.getTypeInfo('anzahl', 3).inferred.type).toBe('number');
    expect(app.metadataTypeManager.getAssignedWidget('anzahl')).toBeNull();
  });

  it('ordnet Endungen über typeByExtension neu zu und meldet das', async () => {
    const { app, plugin } = await setup();
    plugin.registerView('bild', () => {
      throw new Error('wird hier nie geöffnet');
    });
    const updated = vi.fn();
    app.viewRegistry.on('extensions-updated', updated);
    app.viewRegistry.typeByExtension['svg'] = 'bild';
    expect(app.viewRegistry.getTypeByExtension('svg')).toBe('bild');
    app.viewRegistry.typeByExtension['svg'] = undefined;
    expect(app.viewRegistry.isExtensionRegistered('svg')).toBe(false);
    expect(updated).toHaveBeenCalled();
    app.viewRegistry.unregisterView('bild');
    expect(app.viewRegistry.getViewCreatorByType('bild')).toBeUndefined();
  });

  it('meldet Befehle, Tabs, Vorschläge und Hover-Quellen ohne Plugin an und ab', async () => {
    const { app, plugin } = await setup();
    const callback = vi.fn();
    app.commands.addCommand({ id: 'test:frei', name: 'Frei', callback });
    expect(app.commands.executeCommandById('test:frei')).toBe(true);
    expect(callback).toHaveBeenCalledTimes(1);
    app.commands.removeCommand('test:frei');
    expect(app.commands.findCommand('test:frei')).toBeUndefined();

    const tab = new TestTab(app, plugin);
    app.setting.addSettingTab(tab);
    expect(app.setting.settingTabs).toContain(tab);
    app.setting.removeSettingTab(tab);
    expect(app.setting.settingTabs).not.toContain(tab);
    expect(app.setting.containerEl.parentElement).toBeNull();

    const source = { display: 'Test', defaultMod: false };
    app.workspace.hoverLinkSources['test'] = source;
    expect(app.workspace.hoverLinkSources['test']).toBe(source);
    delete app.workspace.hoverLinkSources['test'];
    expect(app.workspace.hoverLinkSources['test']).toBeUndefined();
  });

  it('kennt die Hülle eines Kern-Plugins auch von dessen Instanz aus', async () => {
    const { app } = await setup();
    const wrapper = app.internalPlugins.getPluginById('workspaces');
    expect((wrapper?.instance as { plugin?: unknown }).plugin).toBe(wrapper);
    expect(Object.keys(wrapper!.instance)).not.toContain('plugin');
  });

  it('lässt Plugins Platform ergänzen', () => {
    const own = Object.getOwnPropertyDescriptor(Platform, 'canSplit');
    Object.defineProperty(Platform, 'canSplit', { value: true, configurable: true });
    expect((Platform as { canSplit?: boolean }).canSplit).toBe(true);
    if (!own) delete (Platform as { canSplit?: boolean }).canSplit;
  });

  it('schreibt Text aus JavaScript, auch wenn er fehlt oder eine Zahl ist', () => {
    const el = document.createElement('div');
    setContent(el, 3 as unknown as string);
    expect(el.textContent).toBe('3');
    setContent(el, undefined as unknown as string);
    expect(el.textContent).toBe('');
  });
});
