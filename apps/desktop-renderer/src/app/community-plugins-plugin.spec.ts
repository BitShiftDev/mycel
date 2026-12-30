import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, VAULT_CHANNELS, type VaultMethod } from '@mycel/core';
import {
  CORE_PLUGINS,
  fileExplorerPlugin,
  METADATA_PARSER,
  settingsPlugin,
  VAULT_BRIDGE,
  VaultSession,
  type VaultBridge,
} from '@mycel/ui';
import { inlineMetadataParser } from '@mycel/worker';
import { App } from './app';
import { createCommunityPluginsPlugin } from './community-plugins-plugin';
import type { MycelDiagnostics } from './community-plugins-runtime';
import { MemoryStorage } from './memory-storage.testing';
import { PLUGIN_TRUST_KEY } from './plugin-trust';

/** Kleines Plugin im Aufbau eines esbuild-Bundles: CommonJS, `obsidian` als external. */
const PLUGIN_MAIN = `
const { Plugin } = require('obsidian');
module.exports = class extends Plugin {
  onload() {
    this.addRibbonIcon('dice', 'Testplugin', () => {}).addClass('spec-ribbon');
    this.app.workspace.onLayoutReady(() => this.addStatusBarItem().setText('bereit'));
    this.registerEvent(
      this.app.workspace.on('quit', (tasks) =>
        tasks.add(async () => {
          window.specQuit = (window.specQuit ?? 0) + 1;
        }),
      ),
    );
  }
};
`;

const FILES = {
  'a.md': 'A',
  '.obsidian/community-plugins.json': '["spec-plugin"]',
  '.obsidian/plugins/spec-plugin/manifest.json': JSON.stringify({
    id: 'spec-plugin',
    name: 'Spec-Plugin',
    version: '1.0.0',
    minAppVersion: '1.0.0',
  }),
  '.obsidian/plugins/spec-plugin/main.js': PLUGIN_MAIN,
};

/** Antwortet wie der Renderer auf `closeRequest` des Main-Prozesses. */
let requestClose: (() => Promise<unknown>) | null = null;

function memoryBridge(files: Record<string, string>): VaultBridge {
  const adapter = new MemoryVaultAdapter(files);
  return {
    choose: async () => '/vaults/Test',
    open: async () => ({ root: '/vaults/Test', name: 'Test' }),
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter, args as unknown[]);
    },
    onChanged: () => () => undefined,
    recent: async () => [],
    forgetRecent: async () => undefined,
    onCloseRequest: (handler) => {
      requestClose = handler;
      return () => undefined;
    },
  };
}

async function openVault(storage: Storage) {
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: memoryBridge(FILES) },
      {
        provide: CORE_PLUGINS,
        useValue: [
          fileExplorerPlugin,
          settingsPlugin,
          createCommunityPluginsPlugin({
            nativeRequire: (id) => ({ native: id }),
            ipc: null,
            storage,
          }),
        ],
      },
      { provide: METADATA_PARSER, useValue: inlineMetadataParser },
    ],
  });
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(root.querySelector('.mycel-empty-state button')).not.toBeNull());
  root.querySelector<HTMLButtonElement>('.mycel-empty-state button')!.click();
  await fixture.whenStable();
  return { fixture, root, session: TestBed.inject(VaultSession) };
}

const trustPrompt = () => document.querySelector<HTMLElement>('.mycel-trust-prompt');

afterEach(() => document.querySelector('.modal-container')?.remove());

describe('Community-Plugins in der App', () => {
  it('asks once, then loads the plugin and unloads it with the vault', async () => {
    const storage = new MemoryStorage();
    const { root, session } = await openVault(storage);

    await vi.waitFor(() => expect(trustPrompt()).not.toBeNull());
    expect(trustPrompt()?.textContent).toContain('Spec-Plugin');
    expect(root.querySelector('.spec-ribbon')).toBeNull();

    trustPrompt()!.querySelector<HTMLButtonElement>('button.mod-warning')!.click();
    await vi.waitFor(() => expect(root.querySelector('.spec-ribbon')).not.toBeNull());
    expect(root.querySelector('.status-bar')?.textContent).toContain('bereit');
    expect(JSON.parse(storage.getItem(PLUGIN_TRUST_KEY)!)).toEqual({ '/vaults/Test': true });

    await session.close();
    expect(root.querySelector('.spec-ribbon')).toBeNull();
  });

  it('exposes the global app and the diagnostics while the vault is open', async () => {
    const storage = new MemoryStorage();
    storage.setItem(PLUGIN_TRUST_KEY, JSON.stringify({ '/vaults/Test': true }));
    const { root, session } = await openVault(storage);
    const globals = window as Window & {
      app?: unknown;
      mycelDiagnostics?: MycelDiagnostics;
    };

    await vi.waitFor(() => expect(globals.mycelDiagnostics?.ready).toBe(true));
    expect(globals.app).toBeDefined();
    expect(globals.mycelDiagnostics!.communityPlugins().plugins).toEqual([
      expect.objectContaining({ id: 'spec-plugin', loaded: true, error: null }),
    ]);

    await globals.mycelDiagnostics!.disablePlugin('spec-plugin');
    expect(root.querySelector('.spec-ribbon')).toBeNull();

    await session.close();
    expect(globals.app).toBeUndefined();
    expect(globals.mycelDiagnostics).toBeUndefined();
  });

  it('meldet Plugins das Beenden der App mit quit, den Wechsel des Vaults nicht', async () => {
    const storage = new MemoryStorage();
    storage.setItem(PLUGIN_TRUST_KEY, JSON.stringify({ '/vaults/Test': true }));
    const { root } = await openVault(storage);
    const globals = window as Window & { specQuit?: number };
    delete globals.specQuit;
    await vi.waitFor(() => expect(root.querySelector('.spec-ribbon')).not.toBeNull());

    await expect(requestClose!()).resolves.toEqual({});
    expect(globals.specQuit).toBe(1);
    expect(root.querySelector('.spec-ribbon')).toBeNull();
    delete globals.specQuit;
  });

  it('stays restricted when declined and lists the plugin in the settings', async () => {
    const storage = new MemoryStorage();
    const { root } = await openVault(storage);
    await vi.waitFor(() => expect(trustPrompt()).not.toBeNull());

    trustPrompt()!.querySelector<HTMLButtonElement>('button:not(.mod-warning)')!.click();
    await vi.waitFor(() =>
      expect(JSON.parse(storage.getItem(PLUGIN_TRUST_KEY) ?? '{}')).toEqual({
        '/vaults/Test': false,
      }),
    );
    expect(root.querySelector('.spec-ribbon')).toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: ',', code: 'Comma', ctrlKey: true, bubbles: true }),
    );
    const settings = document.querySelector('.modal.mod-settings');
    const tab = [...(settings?.querySelectorAll<HTMLElement>('.vertical-tab-nav-item') ?? [])].find(
      (item) => item.textContent === 'Community-Plugins',
    );
    tab?.click();
    expect(settings?.querySelector('.vertical-tab-nav-item.is-active')?.textContent).toBe(
      'Community-Plugins',
    );
    expect(settings?.querySelector('[data-plugin-id="spec-plugin"]')?.textContent).toContain(
      'im eingeschränkten Modus nicht geladen',
    );
  });
});
