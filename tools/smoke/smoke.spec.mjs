/**
 * Bauplan 10, Schritt 2: Auswertung des Smoke-Tests und Aufbau des Test-Vaults. Der Lauf mit
 * Electron selbst steckt in `apps/desktop-e2e/src/smoke.e2e.ts`.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { classify, extractGaps, normalizeMessage, renderMarkdown, summarize } from './report.mjs';
import { createSmokeVault, readPluginManifest, SMOKE_NOTES } from './vault.mjs';

/** @param {Partial<import('./smoke.mjs').SmokeResult>} overrides */
function result(overrides = {}) {
  return {
    id: 'demo',
    name: 'Demo',
    loaded: true,
    loadError: null,
    commands: [],
    views: [],
    errors: [],
    missingSymbols: [],
    durationMs: 1000,
    ...overrides,
  };
}

describe('normalizeMessage', () => {
  it('keeps the first line and hides plugin ids and source locations', () => {
    expect(
      normalizeMessage(
        'TypeError: x in demo failed at plugin:demo/main.js:3:89\n    at foo (file:///a.js:1:2)',
        'demo',
      ),
    ).toBe('TypeError: x in <plugin> failed at <ort>');
  });
});

describe('extractGaps', () => {
  it('finds unsupported symbols, missing imports, modules, globals and failing properties', () => {
    expect(
      extractGaps([
        'NotSupportedError: "Plugin.registerBasesView" wird von Mycel noch nicht unterstützt.',
        'Plugin "a" verlangt Modul "moment": Plugins müssen …',
        "TypeError: Cannot read properties of undefined (reading 'getPlugin')",
        'TypeError: this.app.setting.open is not a function',
        'TypeError: n.Menu is not a constructor',
        'Failed to check for updates: TypeError: (0 , rt.requestUrl) is not a function',
        'Plugin "x" konnte nicht geladen werden: main.js warf: ReferenceError: moment is not defined',
      ]),
    ).toEqual({
      symbols: ['Plugin.registerBasesView', 'requestUrl'],
      modules: ['moment'],
      globals: ['moment'],
      properties: ['getPlugin', 'open', 'Menu'],
    });
  });
});

describe('classify', () => {
  const none = new Set();

  it('orders skipped, timeout, load, view and console failures', () => {
    expect(classify(result({ skipped: 'manifest.json fehlt.' }), none)).toBe('skipped');
    expect(classify(result({ timedOut: true }), none)).toBe('timeout');
    expect(classify(result({ loaded: false, loadError: 'kaputt' }), none)).toBe('not-loaded');
    expect(classify(result({ views: [{ type: 'v', ok: false, error: 'x' }] }), none)).toBe(
      'view-errors',
    );
    expect(classify(result({ errors: [{ phase: 'notiz', message: 'Fehler' }] }), none)).toBe(
      'console-errors',
    );
    expect(classify(result(), none)).toBe('passed');
  });

  it('ignores errors of the baseline and echoes of the load error', () => {
    const baseline = new Set(['Fehler ohne Plugin']);
    expect(
      classify(
        result({ errors: [{ phase: 'laden', message: 'Fehler ohne Plugin\n  at x' }] }),
        baseline,
      ),
    ).toBe('passed');
    expect(
      summarize(
        [
          result({
            loaded: false,
            loadError: 'Plugin "demo" konnte nicht geladen werden: kaputt',
            errors: [
              {
                phase: 'laden',
                message: 'PluginLoadError: Plugin "demo" konnte nicht geladen werden: kaputt',
              },
            ],
          }),
        ],
        [],
      ).plugins[0]?.pluginErrors,
    ).toEqual([]);
  });
});

describe('summarize and renderMarkdown', () => {
  const summary = summarize(
    [
      result({ id: 'gut', name: 'Gut', commands: ['gut:los'] }),
      result({
        id: 'kaputt',
        name: 'Kaputt | mit Strich',
        loaded: false,
        loadError: "TypeError: Cannot read properties of undefined (reading 'plugins')",
        missingSymbols: ['Menu'],
      }),
      result({
        id: 'view',
        name: 'View',
        missingSymbols: ['Menu', 'moment'],
        views: [{ type: 'v', ok: false, error: 'Error: View kaputt' }],
      }),
      result({ id: 'leer', name: 'leer', skipped: 'manifest.json fehlt.' }),
    ],
    ['Fehler ohne Plugin'],
  );

  it('computes the rates without skipped plugins and ranks the gaps', () => {
    expect(summary.tested).toBe(3);
    expect(summary.counts).toMatchObject({
      passed: 1,
      'not-loaded': 1,
      'view-errors': 1,
      skipped: 1,
    });
    expect(summary.passRate).toBeCloseTo(1 / 3);
    expect(summary.loadRate).toBeCloseTo(2 / 3);
    expect(summary.missingSymbols).toEqual([
      { name: 'Menu', plugins: ['kaputt', 'view'] },
      { name: 'moment', plugins: ['view'] },
    ]);
    expect(summary.failingProperties).toEqual([{ name: 'plugins', plugins: ['kaputt'] }]);
    expect(summary.missingGlobals).toEqual([]);
  });

  it('renders the rate, the gaps and an escaped plugin table', () => {
    const markdown = renderMarkdown(summary, {
      date: '2026-12-03',
      apiVersion: '1.14.4',
      source: '.cache/corpus/plugins',
    });
    expect(markdown).toContain('**33 % bestanden** (1 von 3), 67 % geladen (2 von 3).');
    expect(markdown).toContain('| `Menu` | 2 | `kaputt`, `view` |');
    expect(markdown).toContain('- Fehler ohne Plugin');
    expect(markdown).toContain('| 2 | Kaputt \\| mit Strich (`kaputt`) | Nicht geladen |');
    expect(markdown).toContain('| 3 | View (`view`) | Views öffnen nicht | 0 | 0/1 |');
  });
});

describe('Test-Vault', () => {
  /** @type {string | undefined} */
  let dir;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  /** @param {Record<string, string>} files */
  async function pluginDir(files) {
    dir = await mkdtemp(path.join(tmpdir(), 'mycel-smoke-spec-'));
    const plugin = path.join(dir, 'plugin');
    await mkdir(plugin);
    for (const [name, content] of Object.entries(files)) {
      await writeFile(path.join(plugin, name), content);
    }
    return plugin;
  }

  it('rejects manifests that are missing, broken or unsafe as folder names', async () => {
    await expect(readPluginManifest(await pluginDir({}))).rejects.toThrow('manifest.json fehlt');
    await rm(/** @type {string} */ (dir), { recursive: true });
    await expect(readPluginManifest(await pluginDir({ 'manifest.json': '{' }))).rejects.toThrow(
      'kein gültiges JSON',
    );
    await rm(/** @type {string} */ (dir), { recursive: true });
    const unsafe = JSON.stringify({ id: '../raus', name: 'x', version: '1' });
    await expect(readPluginManifest(await pluginDir({ 'manifest.json': unsafe }))).rejects.toThrow(
      'ungültige id',
    );
  });

  it('copies the plugin, enables it and writes the notes', async () => {
    const manifest = JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0' });
    const plugin = await pluginDir({ 'manifest.json': manifest, 'main.js': '// main' });
    expect(await readPluginManifest(plugin)).toMatchObject({ id: 'demo' });

    const vault = path.join(/** @type {string} */ (dir), 'vault');
    await createSmokeVault(vault, { dir: plugin, id: 'demo' });
    const read = (/** @type {string} */ file) => readFile(path.join(vault, file), 'utf8');
    expect(await read('.obsidian/community-plugins.json')).toBe('["demo"]');
    expect(await read('.obsidian/app.json')).toBe('{}\n');
    expect(await read('.obsidian/plugins/demo/main.js')).toBe('// main');
    expect(await read('Start.md')).toBe(SMOKE_NOTES['Start.md']);
    await expect(read('.obsidian/plugins/demo/styles.css')).rejects.toThrow();
  });
});
