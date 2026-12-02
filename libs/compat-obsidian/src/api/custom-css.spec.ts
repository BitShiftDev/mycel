// @vitest-environment jsdom
import {
  MemoryVaultAdapter,
  VaultConfig,
  ViewRegistry,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache as MetadataIndex, Vault as VaultModel, WorkspaceLayout } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';

async function setup(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter({
    'Start.md': '',
    '.obsidian/app.json': JSON.stringify({ useMarkdownLinks: true, tabSize: 2 }),
    '.obsidian/appearance.json': JSON.stringify({ theme: 'obsidian', cssTheme: 'Mond' }),
    '.obsidian/themes/Mond/theme.css': '.theme-dark { --mond: 1; }',
    '.obsidian/themes/Mond/manifest.json': JSON.stringify({ name: 'Mond', version: '2.0.0' }),
    '.obsidian/snippets/breit.css': '.breit {}',
    ...files,
  });
  const model = new VaultModel(adapter, { name: 'Test' });
  await model.load();
  const index = new MetadataIndex(model, { parser: { parse: async () => ({}) } });
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  await workbench.appearance.start();
  const runtime = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: new ViewRegistry(),
  });
  const app = new App(workbench, { vault: model, metadataCache: index, workspace: runtime });
  return { adapter, app, workbench };
}

let cleanup: (() => void) | null = null;

afterEach(() => {
  cleanup?.();
  cleanup = null;
  document.head.replaceChildren();
  document.body.className = '';
  document.body.removeAttribute('style');
});

describe('Vault.getConfig', () => {
  it('reads app.json and appearance.json with defaults for known keys', async () => {
    const { app, workbench } = await setup();
    cleanup = () => workbench.appearance.dispose();

    expect(app.vault.getConfig('useMarkdownLinks')).toBe(true);
    expect(app.vault.getConfig('tabSize')).toBe(2);
    expect(app.vault.getConfig('theme')).toBe('obsidian');
    expect(app.vault.getConfig('cssTheme')).toBe('Mond');
    expect(app.vault.getConfig('accentColor')).toBe('');
    expect(app.vault.getConfig('baseFontSize')).toBe(16);
    expect(app.vault.getConfig('newFileLocation')).toBe('root');
    expect(app.vault.getConfig('gibtsNicht')).toBeUndefined();
  });
});

describe('App.customCss', () => {
  it('describes theme and snippets like the plugins in the corpus expect', async () => {
    const { app, workbench } = await setup();
    cleanup = () => workbench.appearance.dispose();
    const { customCss } = app;

    expect(app.customCss).toBe(customCss);
    expect(customCss.theme).toBe('Mond');
    expect(customCss.themes['Mond']).toEqual({ name: 'Mond', version: '2.0.0' });
    expect(customCss.snippets).toEqual(['breit']);
    expect(customCss.enabledSnippets.has('breit')).toBe(false);
    expect(customCss.getThemeFolder()).toBe('.obsidian/themes');
    expect(customCss.getSnippetPath('neu')).toBe('.obsidian/snippets/neu.css');
    expect(customCss.getSnippetPath()).toBe('.obsidian/snippets');
    expect(app.isDarkMode()).toBe(true);
  });

  it('enables a snippet a plugin has just written', async () => {
    const { app, adapter, workbench } = await setup();
    cleanup = () => workbench.appearance.dispose();
    const { customCss } = app;

    await app.vault.adapter.write(customCss.getSnippetPath('plugin'), '.plugin {}');
    customCss.setCssEnabledStatus('plugin', true);
    customCss.readSnippets();
    await vi.waitFor(async () => {
      await workbench.appearance.whenIdle();
      expect(document.head.querySelector('style[data-snippet="plugin"]')?.textContent).toBe(
        '.plugin {}',
      );
    });
    expect(customCss.enabledSnippets.has('plugin')).toBe(true);
    expect(JSON.parse(await adapter.read('.mycel/appearance.json'))).toEqual({
      enabledCssSnippets: ['plugin'],
    });
  });

  it('switches the theme and reports css-change on the workspace', async () => {
    const { app, workbench } = await setup();
    cleanup = () => workbench.appearance.dispose();
    const cssChange = vi.fn();
    app.workspace.on('css-change', cssChange);

    app.customCss.setTheme('');
    await vi.waitFor(async () => {
      await workbench.appearance.whenIdle();
      expect(cssChange).toHaveBeenCalled();
    });

    expect(app.customCss.theme).toBe('');
    expect(document.head.querySelector('style[data-mycel-css="theme"]')?.textContent).toBe('');
  });
});
