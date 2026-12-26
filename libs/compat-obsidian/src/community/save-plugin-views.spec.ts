// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import { TextFileView } from '../workspace/text-file-view';
import { SAVE_VIEWS_WAIT_MS, savePluginViews } from './save-plugin-views';

/** Wie Excalidraw: Ohne die Einstellungen des Plugins lässt sich nichts mehr speichern. */
class DrawingView extends TextFileView {
  plugin!: DrawingPlugin;
  strokes = '';

  getViewType(): string {
    return 'drawing';
  }

  getViewData(): string {
    if (!this.plugin.settings) throw new Error('Einstellungen fehlen');
    return this.strokes;
  }

  setViewData(data: string): void {
    this.strokes = data;
  }

  clear(): void {
    this.strokes = '';
  }
}

class DrawingPlugin extends Plugin {
  settings: object | null = {};

  override onload(): void {
    this.registerView('drawing', (leaf) => Object.assign(new DrawingView(leaf), { plugin: this }));
    this.registerExtensions(['drawing'], 'drawing');
  }

  override onunload(): void {
    this.settings = null;
  }
}

async function setup() {
  document.body.innerHTML = '<div class="workspace"></div>';
  const adapter = new MemoryVaultAdapter({ 'Skizze.drawing': 'Strich' });
  const vault = new VaultModel(adapter);
  await vault.load();
  const metadataCache = new MetadataIndex(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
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
  const app = new App(workbench, { vault, metadataCache, workspace });
  const plugin = new DrawingPlugin(app, {
    id: 'drawing',
    name: 'Drawing',
    author: '',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    description: '',
  });
  plugin.load();
  const leaf = app.workspace.getLeaf();
  await leaf.openFile(app.vault.getFileByPath('Skizze.drawing')!);
  return { adapter, app, plugin, view: leaf.view as DrawingView };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('savePluginViews', () => {
  it('sichert offene Dateien, solange das Plugin noch läuft', async () => {
    const { adapter, app, plugin, view } = await setup();
    view.strokes = 'Strich, noch einer';
    await savePluginViews(app, plugin);
    plugin.unload();
    expect(await adapter.read('Skizze.drawing')).toBe('Strich, noch einer');
  });

  it('meldet Fehler, ohne das Entladen aufzuhalten', async () => {
    const { app, plugin, view } = await setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(view, 'save').mockImplementation(() => {
      throw new Error('kaputt');
    });
    await savePluginViews(app, plugin);
    expect(error).toHaveBeenCalledOnce();
  });

  it('wartet nicht ewig auf ein Plugin, das beim Speichern hängt', async () => {
    const { app, plugin, view } = await setup();
    vi.spyOn(view, 'save').mockReturnValue(new Promise(() => undefined));
    vi.useFakeTimers();
    const saved = savePluginViews(app, plugin);
    await vi.advanceTimersByTimeAsync(SAVE_VIEWS_WAIT_MS);
    await expect(saved).resolves.toBeUndefined();
  });
});
