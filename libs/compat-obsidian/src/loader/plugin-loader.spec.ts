// @vitest-environment jsdom
/**
 * Spike aus Bauplan 12: Der Loader lädt ein unverändertes, wie mit esbuild gebündeltes Plugin
 * und dessen Ribbon-Icon, Befehle, Modal und Einstellungs-Tab funktionieren.
 */
import { MemoryVaultAdapter, Workbench, type Disposable } from '@mycel/api-v2';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { pluginRegistrations } from '../api/plugin';
import { protocolHandler } from '../api/protocol-handlers';
import { PluginLoader, PluginLoadError } from './plugin-loader';

// Pfad relativ zum Projektstamm: Unter jsdom zeigt `import.meta.url` nicht aufs Dateisystem.
const FIXTURE_DIR = join(process.cwd(), 'libs/compat-obsidian/test-fixtures/sample-plugin');
const fixture = (name: string) => readFileSync(join(FIXTURE_DIR, name), 'utf8');

const PLUGIN_DIR = '.obsidian/plugins/mycel-sample';
let detachKeys: Disposable | undefined;

function setup(files: Record<string, string> = {}) {
  document.body.innerHTML = '<div class="workspace-ribbon"></div><div class="status-bar"></div>';
  const vault = new MemoryVaultAdapter({
    '.obsidian/community-plugins.json': '["mycel-sample"]',
    [`${PLUGIN_DIR}/manifest.json`]: fixture('manifest.json'),
    [`${PLUGIN_DIR}/main.js`]: fixture('main.js'),
    [`${PLUGIN_DIR}/styles.css`]: fixture('styles.css'),
    ...files,
  });
  const workbench = new Workbench({
    document,
    vault,
    ribbonEl: document.querySelector<HTMLElement>('.workspace-ribbon')!,
    statusBarEl: document.querySelector<HTMLElement>('.status-bar')!,
  });
  // Wie in der App: Escape in Dialogen und Kürzel laufen über den Keymap (Bauplan 5, P2).
  detachKeys = workbench.keymap.attach(document);
  const app = new App(workbench);
  const nativeRequire = vi.fn((id: string) => ({ native: id }));
  const loader = new PluginLoader({ app, nativeRequire });
  return { vault, workbench, loader };
}

async function loadSample(files: Record<string, string> = {}) {
  const context = setup(files);
  const [result] = await context.loader.loadEnabled();
  if (!result?.ok) throw result?.error ?? new Error('kein Ergebnis');
  return context;
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout'] }));
afterEach(() => {
  detachKeys?.dispose();
  vi.useRealTimers();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('PluginLoader with the sample plugin', () => {
  it('adds a ribbon icon that shows a notice', async () => {
    await loadSample();

    const ribbon = document.querySelector<HTMLElement>('.workspace-ribbon .mycel-sample-ribbon');
    expect(ribbon?.classList.contains('side-dock-ribbon-action')).toBe(true);
    expect(ribbon?.getAttribute('aria-label')).toBe('Beispiel-Plugin');
    expect(ribbon?.querySelector('svg.svg-icon')).not.toBeNull();

    ribbon?.click();
    expect(document.querySelector('.notice-container .notice')?.textContent).toBe(
      'Hallo aus dem Myzel',
    );
    vi.advanceTimersByTime(5000);
    expect(document.querySelector('.notice')).toBeNull();
  });

  it('records the dice icon as missing from the icon set', async () => {
    const { workbench } = await loadSample();
    expect(workbench.icons.missingNames()).toContain('dice');
  });

  it('adds a status bar item and the plugin styles', async () => {
    await loadSample();
    expect(document.querySelector('.status-bar .status-bar-item')?.textContent).toBe(
      'Beispiel aktiv',
    );
    expect(
      document.head.querySelector('style[data-plugin-id="mycel-sample"]')?.textContent,
    ).toContain('.mycel-sample-ribbon');
  });

  it('registers prefixed commands and opens the modal', async () => {
    const { workbench } = await loadSample();
    const { commands } = workbench;

    expect(commands.list().map((c) => [c.id, c.name])).toEqual([
      ['mycel-sample:open-greeting', 'Mycel Sample: Gruß anzeigen'],
      ['mycel-sample:open-greeting-if-set', 'Mycel Sample: Gruß anzeigen, falls gesetzt'],
      ['mycel-sample:insert-greeting', 'Mycel Sample: Gruß einfügen'],
    ]);
    // Editor-Befehle brauchen einen aktiven Editor, den es erst mit P1 gibt.
    expect(commands.listEnabled().map((c) => c.id)).not.toContain('mycel-sample:insert-greeting');

    expect(commands.execute('mycel-sample:open-greeting')).toBe(true);
    const modal = document.querySelector('.modal-container .modal');
    expect(modal?.querySelector('.modal-title')?.textContent).toBe('Beispiel');
    expect(modal?.querySelector('.modal-content .mycel-sample-greeting')?.textContent).toBe(
      'Hallo aus dem Myzel',
    );

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.modal-container')).toBeNull();
  });

  it('saves settings from its setting tab to data.json', async () => {
    const { workbench, vault } = await loadSample();
    const tab = workbench.settingTabs.get('mycel-sample');
    expect(tab?.name).toBe('Mycel Sample');

    tab?.display();
    const input = tab?.containerEl.querySelector<HTMLInputElement>('.setting-item-control input');
    expect(tab?.containerEl.querySelector('.setting-item-name')?.textContent).toBe('Gruß');
    expect(input?.value).toBe('Hallo aus dem Myzel');

    input!.value = 'Servus';
    input!.dispatchEvent(new Event('input'));
    await vi.waitFor(async () =>
      expect(JSON.parse(await vault.read(`${PLUGIN_DIR}/data.json`))).toEqual({
        greeting: 'Servus',
      }),
    );
  });

  it('reads existing plugin data on load', async () => {
    const { workbench } = await loadSample({
      [`${PLUGIN_DIR}/data.json`]: '{ "greeting": "" }',
    });
    // Leerer Gruß: der Befehl mit checkCallback meldet sich als nicht ausführbar.
    expect(workbench.commands.execute('mycel-sample:open-greeting-if-set')).toBe(false);
  });

  it('removes everything it registered on unload', async () => {
    const { workbench, loader } = await loadSample();
    const plugin = loader.getPlugin('mycel-sample') as unknown as { clicks: number };
    document.body.click();
    expect(plugin.clicks).toBe(1);
    expect(vi.getTimerCount()).toBe(1);

    loader.unload('mycel-sample');

    expect(document.querySelector('.side-dock-ribbon-action')).toBeNull();
    expect(document.querySelector('.status-bar-item')).toBeNull();
    expect(document.head.querySelector('style')).toBeNull();
    expect(workbench.commands.list()).toEqual([]);
    expect(workbench.settingTabs.list()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    document.body.click();
    expect(plugin.clicks).toBe(1);
    expect(loader.loadedIds()).toEqual([]);
  });

  it('reports no missing API symbols for the sample plugin', async () => {
    const { loader } = await loadSample();
    expect(loader.missingSymbols()).toEqual([]);
  });
});

describe('PluginLoader errors', () => {
  it('loads nothing without community-plugins.json', async () => {
    const { loader, vault } = setup();
    await vault.trash('.obsidian/community-plugins.json');
    await expect(loader.loadEnabled()).resolves.toEqual([]);
  });

  it('refuses plugins that need a newer API', async () => {
    const { loader } = setup({
      [`${PLUGIN_DIR}/manifest.json`]: fixture('manifest.json').replace('0.15.0', '99.0.0'),
    });
    const [result] = await loader.loadEnabled();
    expect(result?.ok).toBe(false);
    expect(!result?.ok && result?.error.message).toMatch(/benötigt API 99\.0\.0/);
  });

  it('reports a failing onload and keeps loading other plugins', async () => {
    const { loader } = setup({
      '.obsidian/community-plugins.json': '["broken", "mycel-sample"]',
      '.obsidian/plugins/broken/manifest.json': fixture('manifest.json').replace(
        '"mycel-sample"',
        '"broken"',
      ),
      '.obsidian/plugins/broken/main.js': `
        const { Plugin } = require('obsidian');
        module.exports = class extends Plugin {
          onload() { throw new Error('absichtlich kaputt'); }
        };`,
    });
    const results = await loader.loadEnabled();

    expect(results.map((r) => [r.id, r.ok])).toEqual([
      ['broken', false],
      ['mycel-sample', true],
    ]);
    const [broken] = results;
    expect(!broken?.ok && broken?.error).toBeInstanceOf(PluginLoadError);
    expect(!broken?.ok && broken?.error.message).toMatch(/absichtlich kaputt/);
  });

  it('replaces re-added commands and code blocks and accepts protocol and CLI handlers', async () => {
    const { loader, workbench } = setup({
      '.obsidian/community-plugins.json': '["again"]',
      '.obsidian/plugins/again/manifest.json': JSON.stringify({
        id: 'again',
        name: 'Again',
        version: '1.0.0',
      }),
      '.obsidian/plugins/again/main.js': `
        const { Plugin } = require('obsidian');
        module.exports = class extends Plugin {
          onload() {
            this.addCommand({ id: 'mark', name: 'Alt', callback() {} });
            this.addCommand({ id: 'mark', name: 'Neu', callback() {} });
            this.registerObsidianProtocolHandler('open-thing', (params) => params.file);
            this.registerCliHandler('export', 'Exportiert', null, () => 'ok');
            this.registerMarkdownCodeBlockProcessor('ad-note', () => {});
            this.registerMarkdownCodeBlockProcessor('ad-Note', () => {});
          }
        };`,
    });
    const [result] = await loader.loadEnabled();
    expect(result?.ok).toBe(true);
    expect(workbench.commands.list().map((c) => [c.id, c.name])).toEqual([
      ['again:mark', 'Again: Neu'],
    ]);
    const app = loader.getPlugin('again')!.app;
    expect(protocolHandler(app, 'open-thing')?.({ action: 'open-thing', file: 'a.md' })).toBe(
      'a.md',
    );
    expect(workbench.postProcessors.hasCodeBlock('ad-note')).toBe(true);
    app.commands.removeCommand('again:mark');
    expect(workbench.commands.list()).toEqual([]);
    expect(loader.getPlugin('again') && pluginRegistrations(loader.getPlugin('again')!)).toEqual({
      commands: [],
      viewTypes: [],
    });

    loader.unload('again');
    expect(workbench.commands.list()).toEqual([]);
    expect(protocolHandler(app, 'open-thing')).toBeUndefined();
    expect(workbench.postProcessors.hasCodeBlock('ad-note')).toBe(false);
  });

  it('rejects exports that are not a plugin class', async () => {
    const { loader } = setup({ [`${PLUGIN_DIR}/main.js`]: 'module.exports = { default: 42 };' });
    await expect(loader.load('mycel-sample')).rejects.toThrow(/keine Unterklasse von Plugin/);
  });

  it('rejects folder names that leave the plugin folder', async () => {
    const { loader } = setup();
    await expect(loader.load('../../etc')).rejects.toThrow(/ungültiger Ordnername/);
  });

  it('collects symbols that plugins request but Mycel lacks', async () => {
    const { loader } = setup({
      [`${PLUGIN_DIR}/main.js`]: `
        const obsidian = require('obsidian');
        const unused = obsidian.BasesQueryResult;
        module.exports = class extends obsidian.Plugin {};`,
    });
    await loader.load('mycel-sample');
    expect(loader.missingSymbols()).toEqual(['BasesQueryResult']);
  });
});
