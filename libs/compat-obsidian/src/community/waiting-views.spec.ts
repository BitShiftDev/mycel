// @vitest-environment jsdom
/** Wiederhergestellte Tabs warten auf `onload()` des Plugins, dem ihre View gehört. */
import { MemoryVaultAdapter, Workbench, Workspace } from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { CommunityPlugins } from './community-plugins';

const PLUGIN_DIR = '.obsidian/plugins/monat';

/** Wie Calendar: Die View schreibt beim Öffnen fest, was `onload()` bis dahin gelesen hat. */
const MAIN = `
const { ItemView, Plugin } = require('obsidian');
module.exports = class extends Plugin {
  async onload() {
    const plugin = this;
    this.settings = { weekNumbers: false };
    this.registerView('monat', (leaf) => new (class extends ItemView {
      getViewType() { return 'monat'; }
      getDisplayText() { return 'Monat'; }
      async onOpen() { await plugin.saveData(plugin.settings); }
    })(leaf));
    await window.gate;
    this.settings = await this.loadData();
  }
};
`;

const globals = window as unknown as { gate?: Promise<void> };
let open: () => void;
let manager: CommunityPlugins | undefined;

beforeEach(() => {
  globals.gate = new Promise<void>((resolve) => (open = resolve));
});

afterEach(() => {
  manager?.dispose();
  delete globals.gate;
});

/** Ein Vault, in dem beim Start schon ein Tab mit der View des Plugins offen ist. */
async function setup(loadWaitMs: number) {
  const vault = new MemoryVaultAdapter({
    '.obsidian/community-plugins.json': '["monat"]',
    [`${PLUGIN_DIR}/manifest.json`]: JSON.stringify({
      id: 'monat',
      name: 'Monat',
      version: '1.0.0',
      minAppVersion: '1.0.0',
    }),
    [`${PLUGIN_DIR}/main.js`]: MAIN,
    [`${PLUGIN_DIR}/data.json`]: '{"weekNumbers":true}',
  });
  const model = new Vault(vault, { name: 'Test' });
  await model.load();
  const metadataCache = new MetadataCache(model, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  const workbench = new Workbench({
    document,
    vault,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const layout = WorkspaceLayout.create();
  layout.setViewState([...layout.leaves()][0]!, { type: 'monat' });
  const workspace = new Workspace({ document, layout, views: workbench.views });
  manager = new CommunityPlugins({
    app: new App(workbench, { vault: model, metadataCache, workspace }),
    trust: { isTrusted: () => true, setTrusted: () => undefined },
    nativeRequire: () => ({}),
    loadWaitMs,
  });
  const title = async () => {
    await workspace.whenIdle();
    return workspace.activeLeaf?.view?.getDisplayText();
  };
  const data = async () => JSON.parse(await vault.read(`${PLUGIN_DIR}/data.json`)) as unknown;
  return { manager, title, data };
}

describe('Tabs, die auf die View eines Plugins warten', () => {
  it('öffnen erst nach onload(), damit das Plugin seine Daten schon gelesen hat', async () => {
    const { manager, title, data } = await setup(10_000);
    const started = manager.start();
    await vi.waitFor(() => expect(manager.plugins()[0]?.loading).toBe(true));
    expect(await title()).not.toBe('Monat');

    open();
    await started;
    expect(await title()).toBe('Monat');
    expect(await data()).toEqual({ weekNumbers: true });
  });

  it('warten auf ein hängendes onload() nicht länger als die übrigen Plugins', async () => {
    const { manager, title } = await setup(20);

    await manager.start();

    expect(manager.plugins()[0]).toMatchObject({ loading: true, loaded: false });
    expect(await title()).toBe('Monat');
  });
});
