/**
 * Bauplan 10, Schritt 2: Auswertung des Smoke-Tests und Aufbau des Test-Vaults. Der Lauf mit
 * Electron selbst steckt in `apps/desktop-e2e/src/smoke.e2e.ts`.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  classify,
  extractGaps,
  normalizeMessage,
  parseReportJson,
  renderJson,
  renderMarkdown,
  strictProblem,
  summarize,
  trimStack,
} from './report.mjs';
import { COMMAND_NOTES, commandNotes, commandSituation } from './command-notes.mjs';
import { installProbe, PROBE_ID } from './deep.mjs';
import { createSmokeVault, readPluginManifest, SMOKE_NOTES } from './vault.mjs';
import { givenViewState, VIEW_STATES } from './view-states.mjs';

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
      result({
        id: 'flut',
        name: 'Flut',
        errors: [{ phase: 'notiz', message: 'RangeError: Maximum call stack size exceeded' }],
        droppedErrors: 1234,
      }),
    ],
    ['Fehler ohne Plugin'],
  );

  it('computes the rates without skipped plugins and ranks the gaps', () => {
    expect(summary.tested).toBe(4);
    expect(summary.counts).toMatchObject({
      passed: 1,
      'not-loaded': 1,
      'view-errors': 1,
      'console-errors': 1,
      skipped: 1,
    });
    expect(summary.passRate).toBeCloseTo(1 / 4);
    expect(summary.loadRate).toBeCloseTo(3 / 4);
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
    expect(markdown).toContain('**25 % bestanden** (1 von 4), 75 % geladen (3 von 4).');
    expect(markdown).toContain('Maximum call stack size exceeded (+1234 weitere Meldungen) |');
    expect(markdown).toContain('| `Menu` | 2 | `kaputt`, `view` |');
    expect(markdown).toContain('- Fehler ohne Plugin');
    expect(markdown).toContain('| 2 | Kaputt \\| mit Strich (`kaputt`) | Nicht geladen |');
    expect(markdown).toContain(
      '| 3 | View (`view`) | Views öffnen nicht | Laufzeitfehler ohne erkannte Ursache | 0 | 0/1 |',
    );
  });

  it('groups the failed plugins by cause', () => {
    const withNetwork = summarize(
      [
        result({ id: 'gut' }),
        result({
          id: 'netz',
          errors: [{ phase: 'laden', message: 'Failed to load resource: net::ERR_FAILED' }],
        }),
        result({ id: 'kaputt', loaded: false, loadError: 'Error: kaputt' }),
      ],
      [],
    );
    expect(withNetwork.causes.environmentOnly).toEqual(['netz']);
    expect(withNetwork.causes.rows.find((row) => row.cause === 'netzwerk')).toEqual({
      cause: 'netzwerk',
      main: ['netz'],
      all: ['netz'],
    });
    const markdown = renderMarkdown(withNetwork, {
      date: '2026-12-03',
      apiVersion: '1.14.4',
      source: '.cache/corpus/plugins',
    });
    expect(markdown).toMatch(/\| Internet \| 1 \| 1 \| `netz` \|/);
    expect(markdown).toContain(
      '1 Plugins scheitern nur an der Testumgebung (Internet, externe Dienste, Einrichtung); ' +
        'ohne sie läge die Quote bei 67 %.',
    );
    expect(markdown).not.toContain('| Fehlende Interna |');
  });
});

describe('strictProblem', () => {
  /** @param {number} passed @param {number} failed @param {number} [skipped] */
  const summary = (passed, failed, skipped = 0) =>
    summarize(
      [
        ...Array.from({ length: passed }, (_, i) => result({ id: `gut-${i}` })),
        ...Array.from({ length: failed }, (_, i) =>
          result({ id: `rot-${i}`, loaded: false, loadError: 'kaputt' }),
        ),
        ...Array.from({ length: skipped }, (_, i) =>
          result({ id: `leer-${i}`, skipped: 'manifest.json fehlt.' }),
        ),
      ],
      [],
    );

  it('meldet erst eine Quote unter dem Ziel', () => {
    expect(strictProblem(summary(17, 3), 85)).toBeNull();
    expect(strictProblem(summary(16, 4), 85)).toBe(
      'Ziel verfehlt: 16 von 20 Plugins bestanden, verlangt sind 85 %.',
    );
  });

  it('rechnet übersprungene Plugins und einen leeren Lauf nicht schön', () => {
    expect(strictProblem(summary(17, 0, 3), 85)).toBeNull();
    expect(strictProblem(summary(16, 0, 4), 85)).toBe(
      'Ziel verfehlt: 16 von 20 Plugins bestanden, 4 übersprungen, verlangt sind 85 %.',
    );
    expect(strictProblem(summary(0, 0), 85)).not.toBeNull();
  });
});

describe('report.json', () => {
  it('keeps the first frames of a stack trace and says how many it dropped', () => {
    const stack = [
      'TypeError: kaputt',
      ...Array.from({ length: 10 }, (_, i) => `    at f${i} (x.js:${i})`),
    ];
    expect(trimStack(stack.join('\n')).split('\n')).toEqual([
      ...stack.slice(0, 7),
      '    … 4 weitere Zeilen',
    ]);
    expect(trimStack('ohne Stack')).toBe('ohne Stack');
  });

  it('merkt sich einen Lauf ohne Internet', () => {
    const meta = { date: '2026-12-25', apiVersion: '1.16.0', source: 'x', offline: true };
    const summary = summarize([result()], []);
    expect(parseReportJson(renderJson(summary, meta)).meta).toEqual(meta);
    expect(renderMarkdown(summary, meta)).toContain('mit Test-Vault, ohne Internet.');
    expect(renderMarkdown(summary, { ...meta, offline: false })).not.toContain('ohne Internet.');
  });

  it('stores no derived duplicates and recomputes the same report from its raw data', () => {
    const meta = { date: '2026-12-03', apiVersion: '1.14.4', source: 'x' };
    const results = [
      result({ id: 'gut', name: 'Gut', version: '1.0.0', downloads: 10 }),
      result({
        id: 'laut',
        name: 'Laut',
        errors: [
          { phase: 'notiz', message: 'Fehler ohne Plugin' },
          { phase: 'views', message: 'TypeError: (0 , n.requestUrl) is not a function' },
        ],
        droppedErrors: 7,
      }),
    ];
    const summary = summarize(results, ['Fehler ohne Plugin']);
    const json = renderJson(summary, meta);
    const stored = JSON.parse(json);
    expect(stored.plugins[0]).not.toHaveProperty('pluginErrors');
    expect(Object.keys(stored.plugins[0]).slice(0, 5)).toEqual([
      'id',
      'name',
      'version',
      'downloads',
      'status',
    ]);
    expect(stored.plugins[1].droppedErrors).toBe(7);

    const again = parseReportJson(json);
    expect(again.meta).toEqual(meta);
    expect(renderJson(summarize(again.results, again.baseline), again.meta)).toBe(json);
    expect(renderMarkdown(summarize(again.results, again.baseline), again.meta)).toBe(
      renderMarkdown(summary, meta),
    );
  });
});

describe('Views mit vorgegebenen Daten', () => {
  const vault = { commit: 'abc123' };
  const meta = { date: '2026-12-25', apiVersion: '1.16.0', source: 'x' };

  it('kennt nur eingetragene Views, alle anderen öffnen leer', () => {
    expect(givenViewState('obsidian-git', 'git-read-only-file-view', vault)?.state).toEqual({
      file: 'Zweite Notiz.md',
      ref: 'abc123',
    });
    expect(givenViewState('obsidian-git', 'git-view', vault)).toBeNull();
    expect(givenViewState('unbekannt', 'git-read-only-file-view', vault)).toBeNull();
    expect(givenViewState('constructor', 'name', vault)).toBeNull();
    expect(givenViewState('copilot', 'toString', vault)).toBeNull();
  });

  it('gibt nur Daten mit, die JSON übersteht, und nennt Fassung und Fundstelle', () => {
    for (const [plugin, views] of Object.entries(VIEW_STATES)) {
      for (const type of Object.keys(views)) {
        const given = givenViewState(plugin, type, vault);
        expect(given?.version, `${plugin}: ${type}`).toMatch(/^\d+\.\d+\.\d+$/);
        expect(given?.source, `${plugin}: ${type}`).not.toBe('');
        expect(JSON.parse(JSON.stringify(given?.state))).toEqual(given?.state);
      }
    }
  });

  it('beschreibt bei Copilot eine Änderung an der Notiz im Vault', () => {
    const text = SMOKE_NOTES['Zweite Notiz.md'];
    const { changes } = /** @type {{ changes: { added: boolean, value: string }[] }} */ (
      givenViewState('copilot', 'obsidian-copilot-apply-view', vault)?.state
    );
    const before = changes.filter((change) => !change.added).map((change) => change.value);
    expect(before.join('')).toBe(text);
    const turn = givenViewState('copilot', 'copilot-turn-diff-view', vault)?.state;
    expect(turn?.['after']).toBe(text);
    expect(turn?.['before']).not.toBe(text);
  });

  it('nennt im Bericht jede so geöffnete View und die Plugins, die damit bestehen', () => {
    const given = { version: '1.0.0', source: '`openDiff`', state: { file: 'a|b.md' } };
    const summary = summarize(
      [
        result({ id: 'git', version: '1.1.0', views: [{ type: 'diff', ok: true, given }] }),
        result({ id: 'rot', views: [{ type: 'liste', ok: false, error: 'Error: x', given }] }),
        result({ id: 'leer', views: [{ type: 'leer', ok: true }] }),
      ],
      [],
    );
    const markdown = renderMarkdown(summary, meta);
    expect(markdown).toContain('Darunter 1 mit vorgegebenen Daten für einzelne Views: `git`.');
    expect(markdown).toContain(
      '| `git` | 1.1.0 | 1.0.0 | `diff` | öffnet | `openDiff` | {"file":"a\\|b.md"} |',
    );
    expect(markdown).toContain('| `rot` | ? | 1.0.0 | `liste` | öffnet nicht |');
    expect(markdown).not.toContain('| `leer` | ? |');

    const json = renderJson(summary, meta);
    const again = parseReportJson(json);
    expect(renderMarkdown(summarize(again.results, again.baseline), again.meta)).toBe(markdown);
  });

  it('erwähnt ohne solche Views keine Nachhilfe', () => {
    const markdown = renderMarkdown(summarize([result()], []), meta);
    expect(markdown).not.toContain('mit vorgegebenen Daten für einzelne');
    expect(markdown).toMatch(/## Views mit vorgegebenen Daten\n\n.+\n\nKeine\.\n/);
  });
});

describe('Tiefentest', () => {
  it('nennt den Befehl zu einem Fehler und zählt vermisste Teile der API', () => {
    const summary = summarize(
      [
        result({
          id: 'a',
          errors: [{ phase: 'befehle', command: 'a:los', message: 'TypeError: kaputt' }],
          deep: { missing: ['Editor.addHighlights'], settings: null, commands: [] },
        }),
        result({
          id: 'b',
          deep: { missing: ['Editor.addHighlights'], settings: null, commands: [] },
        }),
      ],
      [],
    );
    expect(summary.probed).toEqual([{ name: 'Editor.addHighlights', plugins: ['a', 'b'] }]);
    const meta = { date: '2026-12-22', apiVersion: '1.16.0', source: 'x' };
    const markdown = renderMarkdown(summary, meta);
    expect(markdown).toContain('Vermisste Teile der API');
    expect(markdown).toContain('| `Editor.addHighlights` | 2 | `a`, `b` |');
    const json = renderJson(summary, meta);
    expect(JSON.parse(json).plugins[0].errors[0].command).toBe('a:los');
    const again = parseReportJson(json);
    expect(renderJson(summarize(again.results, again.baseline), again.meta)).toBe(json);
  });

  it('lässt den Abschnitt ohne Tiefentest weg', () => {
    const summary = summarize([result()], []);
    expect(summary.probed).toBeNull();
    const meta = { date: '2026-12-22', apiVersion: '1.16.0', source: 'x' };
    expect(renderMarkdown(summary, meta)).not.toContain('Vermisste Teile der API');
  });

  it('lädt die Sonde vor dem geprüften Plugin', async () => {
    const vault = await mkdtemp(path.join(tmpdir(), 'mycel-smoke-spec-'));
    try {
      await mkdir(path.join(vault, '.obsidian'));
      const list = path.join(vault, '.obsidian/community-plugins.json');
      await writeFile(list, '["demo"]');
      await installProbe(vault);
      expect(JSON.parse(await readFile(list, 'utf8'))).toEqual([PROBE_ID, 'demo']);
      const dir = path.join(vault, '.obsidian/plugins', PROBE_ID);
      expect(await readPluginManifest(dir)).toMatchObject({ id: PROBE_ID });
      expect(await readFile(path.join(dir, 'main.js'), 'utf8')).toContain('ProbePlugin');
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  });
});

describe('Notizen für Befehle', () => {
  const PLUGINS = Object.entries(COMMAND_NOTES);

  it('kennt nur eingetragene Befehle, alle anderen laufen in der Startnotiz', () => {
    const situation = commandSituation('obsidian-kanban', 'obsidian-kanban:view-table');
    expect(situation).toMatchObject({ file: 'Board.md', view: 'kanban' });
    expect(
      commandSituation('obsidian-kanban', 'obsidian-kanban:create-new-kanban-board'),
    ).toBeNull();
    expect(commandSituation('obsidian-kanban', 'anderes:view-table')).toBeNull();
    expect(commandSituation('toString', 'toString:x')).toBeNull();
    expect(commandNotes('toString')).toBeNull();
  });

  it.each(PLUGINS)('%s: jede Lage passt zu den Dateien und nennt ihre Fundstelle', (_id, notes) => {
    /** @type {Record<string, string>} */
    const files = { ...SMOKE_NOTES, ...notes.files };
    expect(notes.version).toMatch(/^\d+\.\d+/);
    // Die Dateien kommen dazu und ersetzen nichts, was auch die anderen Plugins sehen.
    expect(Object.keys(notes.files).filter((file) => file in SMOKE_NOTES)).toEqual([]);
    const commands = notes.situations.flatMap((situation) => situation.commands);
    expect(new Set(commands).size).toBe(commands.length);
    for (const { source, file, beside, cursor, elements, exempt } of notes.situations) {
      expect(source).not.toBe('');
      expect(exempt).not.toBe('');
      expect(files).toHaveProperty([file]);
      if (beside) expect(files).toHaveProperty([beside]);
      const lines = files[file]?.split('\n') ?? [];
      if (cursor) {
        const line = lines.find((l) => l.startsWith(cursor.line));
        expect(line?.length).toBeGreaterThan(cursor.ch);
      }
      if (elements) {
        const scene = JSON.parse(lines[lines.indexOf('```json') + 1] ?? '');
        const ids = scene.elements.map((/** @type {{ id: string }} */ e) => e.id);
        expect(ids).toEqual(expect.arrayContaining([...elements]));
      }
    }
  });

  it('nennt im Bericht, was anläuft, ausgenommen ist, offen bleibt oder überholt ist', () => {
    const command = { ran: false, notices: [] };
    const summary = summarize(
      [
        result({
          id: 'a',
          version: '1.1',
          deep: {
            missing: [],
            settings: null,
            notesVersion: '1.0',
            commands: [
              { ...command, id: 'a:gut', ran: true, file: 'Board.md' },
              { ...command, id: 'a:nie', file: 'Board.md', exempt: 'Liegt am Plugin.' },
              { ...command, id: 'a:doch', ran: true, file: 'Board.md', exempt: 'Lücke.' },
              { ...command, id: 'a:offen', notices: ['Erst anmelden'] },
              { ...command, id: 'a:kaputt', file: 'Leer.md', problem: 'Leer.md öffnet nicht.' },
            ],
          },
        }),
      ],
      [],
    );
    const meta = { date: '2026-12-26', apiVersion: '1.16.0', source: 'x' };
    const markdown = renderMarkdown(summary, meta);
    expect(markdown).toContain('**2 von 5 Befehlen laufen an.**');
    expect(markdown).toContain('| `a` | 1.1 | 1.0 | 2/5 | 4 | 1 | 2 |');
    expect(markdown).not.toContain('`a:gut`');
    expect(markdown).toContain('| `a:nie` | Board.md | ausgenommen | Liegt am Plugin. |');
    expect(markdown).toContain('| `a:doch` | Board.md | läuft an, Ausnahme überholt | Lücke. |');
    expect(markdown).toContain('| `a:offen` | Start.md | läuft nicht an | Erst anmelden |');
    expect(markdown).toContain('| `a:kaputt` | Leer.md | läuft nicht an | Leer.md öffnet nicht. |');
    expect(renderMarkdown(summarize([result()], []), meta)).not.toContain('Befehle im Tiefentest');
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
    expect(await createSmokeVault(vault, { dir: plugin, id: 'demo' })).toEqual({ commit: null });
    await expect(readFile(path.join(vault, '.git/HEAD'))).rejects.toThrow();
    const read = (/** @type {string} */ file) => readFile(path.join(vault, file), 'utf8');
    expect(await read('.obsidian/community-plugins.json')).toBe('["demo"]');
    expect(await read('.obsidian/app.json')).toBe('{}\n');
    expect(await read('.obsidian/plugins/demo/main.js')).toBe('// main');
    expect(await read('Start.md')).toBe(SMOKE_NOTES['Start.md']);
    expect(await read('Home.md')).toContain('# Home');
    await expect(read('.obsidian/plugins/demo/styles.css')).rejects.toThrow();
    expect(JSON.parse(await read('.mycel/appearance.json'))).toEqual({ mycelDesign: 'classic' });

    await createSmokeVault(vault, null, { newDesign: true });
    expect(JSON.parse(await read('.mycel/appearance.json'))).toEqual({ mycelDesign: 'mycel' });
  });

  it('legt die Notizen für Befehle nur im Tiefentest an', async () => {
    const plugin = await pluginDir({ 'manifest.json': '{}', 'main.js': '' });
    const vault = path.join(path.dirname(plugin), 'vault');
    const board = path.join(vault, 'Board.md');
    await createSmokeVault(vault, { dir: plugin, id: 'obsidian-kanban' });
    await expect(readFile(board, 'utf8')).rejects.toThrow('ENOENT');
    await createSmokeVault(vault, { dir: plugin, id: 'obsidian-kanban' }, { deep: true });
    expect(await readFile(board, 'utf8')).toContain('kanban-plugin: board');
  });

  it('gives Git a repository with one commit and one changed note', async () => {
    const manifest = JSON.stringify({ id: 'obsidian-git', name: 'Git', version: '1.0.0' });
    const plugin = await pluginDir({ 'manifest.json': manifest, 'main.js': '' });
    const vault = path.join(/** @type {string} */ (dir), 'vault');
    const { commit } = await createSmokeVault(vault, { dir: plugin, id: 'obsidian-git' });
    /** @param {...string} args */
    const git = (...args) =>
      execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
        cwd: vault,
        encoding: 'utf8',
      }).trim();
    expect(git('log', '--format=%H')).toBe(commit);
    expect(git('diff', '--name-only')).toBe('Zweite Notiz.md');
    expect(git('show', `${commit}:Zweite Notiz.md`)).toBe(SMOKE_NOTES['Zweite Notiz.md'].trim());
  });
});
