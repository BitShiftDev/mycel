// @vitest-environment jsdom
/**
 * Bauplan 6.4: Community-Plugins laufen erst, wenn der Nutzer dem Vault vertraut; Aktivieren und
 * Deaktivieren landen in `community-plugins.json`.
 */
import { MemoryVaultAdapter, SettingsModal, Workbench, type Disposable } from '@mycel/api-v2';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import {
  CommunityPlugins,
  type CommunityPluginsOptions,
  type PluginTrust,
  type SlowLoadEvent,
} from './community-plugins';
import { CommunityPluginsTab } from './community-plugins-tab';
import { confirmCommunityPlugins } from './trust-prompt';

const FIXTURE_DIR = join(process.cwd(), 'libs/compat-obsidian/test-fixtures/sample-plugin');
const fixture = (name: string) => readFileSync(join(FIXTURE_DIR, name), 'utf8');
const SAMPLE_DIR = '.obsidian/plugins/mycel-sample';

let detachKeys: Disposable | undefined;
let manager: CommunityPlugins | undefined;

function sampleFiles(): Record<string, string> {
  return {
    [`${SAMPLE_DIR}/manifest.json`]: fixture('manifest.json'),
    [`${SAMPLE_DIR}/main.js`]: fixture('main.js'),
  };
}

function brokenPlugin(id: string, main: string): Record<string, string> {
  return {
    [`.obsidian/plugins/${id}/manifest.json`]: JSON.stringify({
      id,
      name: `Kaputt ${id}`,
      version: '0.1.0',
      minAppVersion: '0.15.0',
    }),
    [`.obsidian/plugins/${id}/main.js`]: main,
  };
}

function setup(
  files: Record<string, string>,
  trusted = false,
  options: Partial<CommunityPluginsOptions> = {},
) {
  document.body.innerHTML = '<div class="workspace-ribbon"></div><div class="status-bar"></div>';
  const vault = new MemoryVaultAdapter(files);
  const workbench = new Workbench({
    document,
    vault,
    ribbonEl: document.querySelector<HTMLElement>('.workspace-ribbon')!,
    statusBarEl: document.querySelector<HTMLElement>('.status-bar')!,
  });
  detachKeys = workbench.keymap.attach(document);
  let isTrusted = trusted;
  const trust: PluginTrust = {
    isTrusted: () => isTrusted,
    setTrusted: vi.fn((value: boolean) => {
      isTrusted = value;
    }),
  };
  const app = new App(workbench);
  manager = new CommunityPlugins({
    app,
    trust,
    nativeRequire: (id) => ({ native: id }),
    ...options,
  });
  return { vault, workbench, trust, manager, app };
}

const ribbon = () => document.querySelector('.mycel-sample-ribbon');

afterEach(() => {
  manager?.dispose();
  manager = undefined;
  detachKeys?.dispose();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('CommunityPlugins', () => {
  it('lists installed plugins but loads nothing in restricted mode', async () => {
    const { manager } = setup({
      '.obsidian/community-plugins.json': '["mycel-sample"]',
      ...sampleFiles(),
    });
    await manager.start();

    expect(manager.restricted).toBe(true);
    expect(manager.plugins()).toMatchObject([
      { id: 'mycel-sample', folder: 'mycel-sample', enabled: true, loaded: false, error: null },
    ]);
    expect(ribbon()).toBeNull();
  });

  it('loads enabled plugins once the vault is trusted and unloads them again', async () => {
    const { manager, trust } = setup({
      '.obsidian/community-plugins.json': '["mycel-sample"]',
      ...sampleFiles(),
    });
    await manager.start();
    const changes = vi.fn();
    manager.onChange(changes);

    await manager.setRestricted(false);
    expect(trust.setTrusted).toHaveBeenCalledWith(true);
    expect(ribbon()).not.toBeNull();
    expect(manager.plugins()[0]?.loaded).toBe(true);
    expect(changes).toHaveBeenCalled();

    await manager.setRestricted(true);
    expect(ribbon()).toBeNull();
    expect(manager.getPlugin('mycel-sample')).toBeUndefined();
  });

  it('loads at start when the vault is already trusted', async () => {
    const { manager } = setup(
      { '.obsidian/community-plugins.json': '["mycel-sample"]', ...sampleFiles() },
      true,
    );
    await manager.start();
    expect(ribbon()).not.toBeNull();
  });

  it('writes community-plugins.json when enabling and disabling', async () => {
    const { manager, vault } = setup(
      { '.obsidian/community-plugins.json': '["other"]', ...sampleFiles() },
      true,
    );
    await manager.start();

    await manager.setEnabled('mycel-sample', true);
    expect(JSON.parse(await vault.read('.obsidian/community-plugins.json'))).toEqual([
      'other',
      'mycel-sample',
    ]);
    expect(ribbon()).not.toBeNull();

    await manager.setEnabled('mycel-sample', false);
    expect(JSON.parse(await vault.read('.obsidian/community-plugins.json'))).toEqual(['other']);
    expect(ribbon()).toBeNull();
  });

  it('records load errors without stopping the other plugins', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { manager } = setup(
      {
        '.obsidian/community-plugins.json': '["broken", "mycel-sample", "missing"]',
        ...brokenPlugin('broken', 'throw new Error("kaputt beim Laden")'),
        ...sampleFiles(),
        '.obsidian/plugins/no-manifest/main.js': '',
      },
      true,
    );
    await manager.start();

    expect(ribbon()).not.toBeNull();
    expect(manager.failures().map((failure) => failure.id)).toEqual(['broken', 'missing']);
    const byId = new Map(manager.plugins().map((plugin) => [plugin.id, plugin]));
    expect(byId.get('broken')?.error).toContain('kaputt beim Laden');
    expect(byId.get('no-manifest')).toMatchObject({
      manifest: null,
      error: 'manifest.json fehlt.',
    });
    expect(console.error).toHaveBeenCalled();
  });

  it('reports registrations, errors and missing symbols for the smoke test', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const demo = `
      const obsidian = require('obsidian');
      class DemoView extends obsidian.ItemView {
        getViewType() { return 'demo-view'; }
        getDisplayText() { return 'Demo'; }
      }
      module.exports = class extends obsidian.Plugin {
        onload() {
          this.addCommand({ id: 'go', name: 'Los', callback() {} });
          this.registerView('demo-view', (leaf) => new DemoView(leaf));
          void obsidian.gibtEsNicht;
        }
      };`;
    const { manager } = setup(
      {
        '.obsidian/community-plugins.json': '["demo", "broken"]',
        ...brokenPlugin('demo', demo),
        ...brokenPlugin('broken', 'throw new Error("kaputt beim Laden")'),
      },
      true,
    );
    await manager.start();

    const report = manager.diagnostics();
    expect(report.restricted).toBe(false);
    expect(report.missingSymbols).toEqual(['gibtEsNicht']);
    const byId = new Map(report.plugins.map((plugin) => [plugin.id, plugin]));
    expect(byId.get('demo')).toEqual({
      id: 'demo',
      enabled: true,
      loaded: true,
      loading: false,
      error: null,
      commands: ['demo:go'],
      viewTypes: ['demo-view'],
    });
    expect(byId.get('broken')).toMatchObject({ loaded: false, commands: [], viewTypes: [] });
    expect(byId.get('broken')?.error).toContain('kaputt beim Laden');

    await manager.setEnabled('demo', false);
    expect(manager.diagnostics().plugins.find((plugin) => plugin.id === 'demo')).toMatchObject({
      loaded: false,
      viewTypes: [],
    });
  });

  it('contributes enabled plugins, versions and missing symbols to the issue report', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { manager } = setup(
      {
        '.obsidian/community-plugins.json': '["broken"]',
        ...brokenPlugin('broken', 'require("obsidian").fehlt; throw new Error("kaputt")'),
        ...brokenPlugin('idle', 'module.exports = class {}'),
      },
      true,
    );
    await manager.start();

    const report = manager.issueReport();
    expect(report.compatVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(report.pluginsRestricted).toBe(false);
    expect(report.missingSymbols).toEqual(['fehlt']);
    expect(report.plugins).toEqual([
      {
        id: 'broken',
        name: 'Kaputt broken',
        version: '0.1.0',
        loaded: false,
        loading: false,
        error: expect.stringContaining('kaputt') as string,
      },
    ]);
  });

  it('lets plugins find each other through app.plugins', async () => {
    const { manager, workbench } = setup(
      {
        '.obsidian/community-plugins.json': '["mycel-sample", "broken"]',
        ...sampleFiles(),
        ...brokenPlugin('broken', 'throw new Error("kaputt")'),
      },
      true,
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await manager.start();
    const app = manager.getPlugin('mycel-sample')!.app;

    expect(app.plugins.isEnabled()).toBe(true);
    expect(Object.keys(app.plugins.plugins)).toEqual(['mycel-sample']);
    expect(app.plugins.getPlugin('mycel-sample')).toBe(manager.getPlugin('mycel-sample'));
    expect(app.plugins.getPlugin('broken')).toBeNull();
    expect(Object.keys(app.plugins.manifests).sort()).toEqual(['broken', 'mycel-sample']);
    expect([...app.plugins.enabledPlugins]).toEqual(['mycel-sample', 'broken']);

    await app.plugins.disablePluginAndSave('mycel-sample');
    expect(app.plugins.getPlugin('mycel-sample')).toBeNull();
    expect(app.plugins.enabledPlugins.has('mycel-sample')).toBe(false);
    expect(workbench.commands.list()).toEqual([]);
  });

  it('answers app.internalPlugins for the built-in features Mycel has', () => {
    const { app } = setup({});
    expect(app.internalPlugins.getEnabledPluginById('global-search')?.id).toBe('global-search');
    // Kern-Plugins ohne Gegenstück gibt es als abgeschaltete Hülle, wie Plugins es erwarten.
    expect(app.internalPlugins.getPluginById('slides')).toMatchObject({
      enabled: false,
      instance: { id: 'slides', options: {} },
    });
    expect(app.internalPlugins.getEnabledPluginById('slides')).toBeNull();
    expect(app.internalPlugins.getEnabledPluginById('bases')?.id).toBe('bases');
    expect(app.internalPlugins.getEnabledPluginById('canvas')?.id).toBe('canvas');
    for (const id of ['file-recovery', 'note-composer', 'workspaces']) {
      expect(app.internalPlugins.getEnabledPluginById(id)?.id).toBe(id);
    }
    expect(app.internalPlugins.getEnabledPluginById('note-composer')?.options).toEqual({
      replacementText: 'link',
      template: '',
    });
    // Der Graph ist aktiv und liefert seine Einstellungen samt Voreinstellungen.
    expect(app.internalPlugins.getEnabledPluginById('graph')?.options).toMatchObject({
      showTags: false,
      linkDistance: 250,
    });
    expect(app.internalPlugins.getPluginById('gibt-es-nicht')).toBeNull();
    document.body.classList.add('theme-dark');
    expect(app.getTheme()).toBe('obsidian');
    document.body.classList.remove('theme-dark');
    expect(app.getTheme()).toBe('moonstone');
  });

  it('shows the settings of daily notes and templates in app.internalPlugins', async () => {
    const { app, workbench } = setup({});
    const dailyNotes = app.internalPlugins.getEnabledPluginById('daily-notes');
    // Ohne eigene Einrichtung ist nichts gesetzt; Voreinstellungen ergänzen Plugins selbst.
    expect(dailyNotes?.options).toEqual({});
    await workbench.config.updatePluginOptions('daily-notes', { folder: 'Journal/' });
    expect(dailyNotes?.options).toEqual({ folder: 'Journal' });
    expect(app.internalPlugins.getPluginById('templates')?.instance.options).toEqual({
      folder: '',
      dateFormat: 'YYYY-MM-DD',
      timeFormat: 'HH:mm',
    });
  });

  it('analyses main.js for the settings and the trust prompt', async () => {
    const { manager } = setup({
      ...brokenPlugin('net', 'var h = require("https"); module.exports = {};'),
      ...sampleFiles(),
    });
    await manager.start();
    expect(await manager.capabilities('net')).toEqual(['network']);
    expect(await manager.capabilities('mycel-sample')).toEqual([]);
  });

  it('unloads everything on dispose and ignores later requests', async () => {
    const { manager } = setup(
      { '.obsidian/community-plugins.json': '["mycel-sample"]', ...sampleFiles() },
      true,
    );
    await manager.start();
    manager.dispose();
    expect(ribbon()).toBeNull();
    await manager.setRestricted(false);
    expect(ribbon()).toBeNull();
  });
});

describe('CommunityPluginsTab', () => {
  async function openTab(trusted: boolean, confirm: boolean) {
    const context = setup(
      { '.obsidian/community-plugins.json': '["mycel-sample"]', ...sampleFiles() },
      trusted,
    );
    await context.manager.start();
    const confirmTrust = vi.fn(async () => confirm);
    context.workbench.settingTabs.add(
      new CommunityPluginsTab(context.workbench, context.manager, confirmTrust),
    );
    new SettingsModal(context.workbench).open('community-plugins');
    return { ...context, confirmTrust };
  }

  const restrictedToggle = () =>
    document.querySelector<HTMLElement>('.mycel-community-plugins .checkbox-container')!;
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('shows installed plugins and the restricted mode', async () => {
    await openTab(false, false);
    const pluginEl = document.querySelector('[data-plugin-id="mycel-sample"]');
    expect(pluginEl?.querySelector('.setting-item-name')?.textContent).toBe('Mycel Sample');
    expect(pluginEl?.textContent).toContain('im eingeschränkten Modus nicht geladen');
    expect(restrictedToggle().classList.contains('is-enabled')).toBe(true);
  });

  it('asks before leaving restricted mode and keeps it on when declined', async () => {
    const { confirmTrust, manager } = await openTab(false, false);
    restrictedToggle().click();
    await settled();
    expect(confirmTrust).toHaveBeenCalledOnce();
    expect(manager.restricted).toBe(true);
    expect(restrictedToggle().classList.contains('is-enabled')).toBe(true);
  });

  it('loads plugins and lists their settings tab after confirmation', async () => {
    const { manager } = await openTab(false, true);
    restrictedToggle().click();
    await vi.waitFor(() => expect(ribbon()).not.toBeNull());
    expect(manager.restricted).toBe(false);
    expect(
      [...document.querySelectorAll('.vertical-tab-nav-item')].map((el) => el.textContent),
    ).toEqual(['Community-Plugins', 'Mycel Sample']);
  });

  it('disables a plugin from its toggle', async () => {
    const { vault } = await openTab(true, true);
    document
      .querySelector<HTMLElement>('[data-plugin-id="mycel-sample"] .checkbox-container')!
      .click();
    await vi.waitFor(() => expect(ribbon()).toBeNull());
    expect(JSON.parse(await vault.read('.obsidian/community-plugins.json'))).toEqual([]);
  });
});

describe('confirmCommunityPlugins', () => {
  it('names the plugins with their capabilities and defaults to staying restricted', async () => {
    const { workbench } = setup({});
    const answer = confirmCommunityPlugins(workbench, [
      { name: 'Netz', capabilities: ['process', 'network'] },
    ]);
    const modal = document.querySelector('.modal.mycel-trust-prompt');
    expect(modal?.textContent).toContain('Netz');
    expect(modal?.querySelector('.mycel-plugin-capabilities')?.textContent).toBe(
      'startet andere Programme, nutzt das Netzwerk',
    );
    expect(document.activeElement?.textContent).toBe('Eingeschränkt bleiben');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(answer).resolves.toBe(false);
    expect(document.querySelector('.modal-container')).toBeNull();
  });

  it('resolves true for the warning button', async () => {
    const { workbench } = setup({});
    const answer = confirmCommunityPlugins(workbench, []);
    document.querySelector<HTMLElement>('.mycel-trust-prompt button.mod-warning')!.click();
    await expect(answer).resolves.toBe(true);
  });
});

/** Ein Plugin, dessen `onload()` wartet, bis der Test `gate` öffnet oder scheitern lässt. */
const SLOW_MAIN = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  async onload() {
    this.addStatusBarItem().addClass('slow-early');
    await window.slowGate;
    this.addStatusBarItem().addClass('slow-late');
  }
};
`;

describe('CommunityPlugins mit einem langsamen onload()', () => {
  let open: () => void;
  let fail: (error: Error) => void;
  const globals = window as unknown as { slowGate?: Promise<void> };

  beforeEach(() => {
    globals.slowGate = new Promise<void>((resolve, reject) => {
      open = resolve;
      fail = reject;
    });
  });

  afterEach(() => delete globals.slowGate);

  async function startSlow() {
    const events: SlowLoadEvent[] = [];
    const context = setup(
      {
        ...brokenPlugin('langsam', SLOW_MAIN),
        ...sampleFiles(),
        '.obsidian/community-plugins.json': '["langsam", "mycel-sample"]',
      },
      true,
      { loadWaitMs: 20, onSlowLoad: (event) => events.push(event) },
    );
    await context.manager.start();
    const slow = () => context.manager.plugins().find((plugin) => plugin.id === 'langsam')!;
    return { ...context, events, slow };
  }

  const states = (events: SlowLoadEvent[]) => events.map((event) => event.state);
  const statusBar = (cls: string) => document.querySelector(`.status-bar .${cls}`);

  it('lädt nach der Wartezeit die übrigen und meldet den späteren Erfolg', async () => {
    const { manager, events, slow } = await startSlow();

    expect(ribbon()).not.toBeNull();
    expect(slow()).toMatchObject({ loading: true, loaded: false, error: null });
    expect(events).toEqual([{ id: 'langsam', name: 'Kaputt langsam', state: 'waiting' }]);
    const changed = vi.fn();
    manager.onChange(changed);

    open();
    await vi.waitFor(() => expect(slow()).toMatchObject({ loading: false, loaded: true }));
    expect(states(events)).toEqual(['waiting', 'loaded']);
    expect(changed).toHaveBeenCalled();
    expect(statusBar('slow-late')).not.toBeNull();
  });

  it('hält einen Fehler nach der Wartezeit fest und räumt auf', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { manager, events, slow } = await startSlow();

    fail(new Error('zu spät'));
    await vi.waitFor(() => expect(states(events)).toEqual(['waiting', 'failed']));
    expect(slow()).toMatchObject({ loading: false, loaded: false });
    expect(slow().error).toContain('zu spät');
    expect(manager.failures().map((failure) => failure.id)).toEqual(['langsam']);
    expect(statusBar('slow-early')).toBeNull();
  });

  it('lässt sich während des Ladens deaktivieren; spätere Anmeldungen verschwinden', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { manager, events, slow } = await startSlow();

    await manager.setEnabled('langsam', false);
    expect(slow()).toMatchObject({ enabled: false, loading: false, loaded: false });
    expect(statusBar('slow-early')).toBeNull();

    open();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(statusBar('slow-late')).toBeNull();
    expect(slow()).toMatchObject({ loaded: false, error: null });
    expect(states(events)).toEqual(['waiting']);
    expect(error).not.toHaveBeenCalled();
  });

  it('entlädt noch ladende Plugins mit dem eingeschränkten Modus und beim Schließen', async () => {
    const { manager, slow } = await startSlow();

    await manager.setRestricted(true);
    expect(slow().loading).toBe(false);
    expect(statusBar('slow-early')).toBeNull();

    await manager.setRestricted(false);
    expect(slow().loading).toBe(true);
    manager.dispose();
    expect(statusBar('slow-early')).toBeNull();
    open();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(statusBar('slow-late')).toBeNull();
  });

  it('zeigt im Einstellungs-Tab, dass das Plugin noch startet', async () => {
    const { manager, workbench } = await startSlow();
    const tab = new CommunityPluginsTab(workbench, manager, async () => true);
    tab.display();
    const row = () => tab.containerEl.querySelector('[data-plugin-id="langsam"]')!;
    expect(row().textContent).toContain('Startet noch');

    open();
    await vi.waitFor(() => expect(row().textContent).not.toContain('Startet noch'));
    tab.hide();
  });
});
