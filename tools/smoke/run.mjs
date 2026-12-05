// Smoke-Test über die Community-Plugins aus der Korpus-Analyse (Bauplan 10, Schritt 2): startet
// die gebaute App je Plugin einmal, aktiviert genau dieses Plugin und schreibt Quote, fehlende
// Symbole und Fehlermeldungen nach `.cache/smoke/`.
//
// Aufruf: npm run smoke -- [--plugins .cache/corpus/plugins] [--only id,id] [--top 100]
//                          [--concurrency 2] [--timeout 60000] [--settle 750] [--out .cache/smoke]
//                          [--headless]
//
// --headless zeichnet ohne Bildschirm (`--ozone-platform=headless`), sodass nicht hundert Fenster
// nacheinander aufgehen und der Lauf auch auf Rechnern ohne Desktop geht.
//
// Mit --report-only startet nichts: report.md und report.json entstehen neu aus den Rohdaten
// des letzten Laufs in --out, etwa nach einer Änderung an der Auswertung.
//
// Achtung: Dabei läuft fremder Plugin-Code mit vollem Node-Zugriff, wie in Obsidian auch. Jeder
// Lauf nutzt ein frisches Profil und einen Vault im Temp-Ordner, das echte Profil bleibt unberührt.
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  parseReportJson,
  renderJson,
  renderMarkdown,
  STATUS_LABELS,
  summarize,
} from './report.mjs';
import { runBaseline, smokeTestPlugin } from './smoke.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Führt `task` für alle Einträge aus, höchstens `limit` gleichzeitig; Reihenfolge bleibt erhalten.
 * @template T, R
 * @param {readonly T[]} items @param {number} limit @param {(item: T, index: number) => Promise<R>} task
 */
async function mapLimited(items, limit, task) {
  /** @type {R[]} */
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(/** @type {T} */ (items[i]), i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Plugin-Ordner in `pluginsDir`, sortiert nach Downloads laut `report.json` der Korpus-Analyse
 * daneben (falls vorhanden), sonst nach Namen.
 * @param {string} pluginsDir
 * @returns {Promise<{ folder: string, downloads?: number }[]>}
 */
async function listPlugins(pluginsDir) {
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);
  /** @type {Map<string, number>} */
  const downloads = new Map();
  const corpusReport = path.join(path.dirname(pluginsDir), 'report.json');
  if (existsSync(corpusReport)) {
    const report = JSON.parse(await readFile(corpusReport, 'utf8'));
    for (const plugin of report.plugins ?? []) downloads.set(plugin.id, plugin.downloads ?? 0);
  }
  return folders
    .map((folder) => {
      const count = downloads.get(folder);
      return count === undefined ? { folder } : { folder, downloads: count };
    })
    .sort((a, b) => (b.downloads ?? -1) - (a.downloads ?? -1) || a.folder.localeCompare(b.folder));
}

/** Die Kompatibilitätsversion, die Mycel Plugins meldet (Bauplan 6.1). */
async function compatApiVersion() {
  const source = await readFile(path.join(root, 'libs/compat-obsidian/src/api/version.ts'), 'utf8');
  return /COMPAT_API_VERSION = '([^']+)'/.exec(source)?.[1] ?? 'unbekannt';
}

async function main() {
  const { values } = parseArgs({
    options: {
      plugins: { type: 'string', default: '.cache/corpus/plugins' },
      only: { type: 'string' },
      top: { type: 'string' },
      out: { type: 'string', default: '.cache/smoke' },
      concurrency: { type: 'string', default: '2' },
      timeout: { type: 'string', default: '60000' },
      settle: { type: 'string', default: '750' },
      'report-only': { type: 'boolean', default: false },
      headless: { type: 'boolean', default: false },
    },
  });
  const outDir = path.resolve(root, values.out);
  if (values['report-only']) {
    const { meta, results, baseline } = parseReportJson(
      await readFile(path.join(outDir, 'report.json'), 'utf8'),
    );
    await writeReport(outDir, summarize(results, baseline), meta);
    return;
  }
  const concurrency = Number.parseInt(values.concurrency, 10);
  const timeoutMs = Number.parseInt(values.timeout, 10);
  const settleMs = Number.parseInt(values.settle, 10);
  const top = values.top === undefined ? Infinity : Number.parseInt(values.top, 10);
  if (!(concurrency > 0) || !(timeoutMs > 0) || !(settleMs >= 0) || !(top > 0)) {
    throw new Error('--concurrency, --timeout, --settle und --top brauchen positive Zahlen.');
  }
  if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
    throw new Error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  }

  const pluginsDir = path.resolve(root, values.plugins);
  if (!existsSync(pluginsDir)) {
    throw new Error(`${values.plugins} fehlt. Vorher \`npm run corpus\` ausführen.`);
  }
  const only = values.only ? new Set(values.only.split(',').map((id) => id.trim())) : null;
  const selected = (await listPlugins(pluginsDir))
    .filter((plugin) => !only || only.has(plugin.folder))
    .slice(0, top);
  if (selected.length === 0) throw new Error('Keine Plugins ausgewählt.');

  const electronArgs = values.headless
    ? ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000']
    : [];
  const options = { root, timeoutMs, settleMs, electronArgs };
  console.log('Grundlinie ohne Plugin …');
  const baseline = await runBaseline(options);
  console.log(`  ${baseline.length} Konsolenfehler ohne Plugin.`);

  console.log(`Teste ${selected.length} Plugins, ${concurrency} gleichzeitig …`);
  let done = 0;
  const results = await mapLimited(selected, concurrency, async (plugin) => {
    const result = await smokeTestPlugin(path.join(pluginsDir, plugin.folder), options);
    const outcome = result.skipped
      ? `übersprungen (${result.skipped})`
      : result.timedOut
        ? 'Zeitüberschreitung'
        : result.loaded
          ? `geladen, ${result.errors.length} Konsolenfehler`
          : `nicht geladen: ${result.loadError}`;
    done++;
    console.log(`  [${done}/${selected.length}] ${result.id}: ${outcome}`);
    return plugin.downloads === undefined ? result : { ...result, downloads: plugin.downloads };
  });

  const summary = summarize(results, baseline);
  const meta = {
    date: new Date().toISOString().slice(0, 10),
    apiVersion: await compatApiVersion(),
    source: pluginsDir.startsWith(root) ? path.relative(root, pluginsDir) : pluginsDir,
  };
  await writeReport(outDir, summary, meta);
}

/**
 * @param {string} outDir
 * @param {ReturnType<typeof summarize>} summary
 * @param {{ date: string, apiVersion: string, source: string }} meta
 */
async function writeReport(outDir, summary, meta) {
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'report.md'), renderMarkdown(summary, meta));
  await writeFile(path.join(outDir, 'report.json'), renderJson(summary, meta));
  console.log(
    `Fertig: ${summary.counts.passed} von ${summary.tested} bestanden ` +
      `(${(summary.passRate * 100).toFixed(0)} %), ${summary.loaded} geladen. ` +
      Object.entries(STATUS_LABELS)
        .filter(([status]) => status !== 'passed')
        .map(
          ([status, label]) =>
            `${label}: ${summary.counts[/** @type {keyof typeof STATUS_LABELS} */ (status)]}`,
        )
        .join(', ') +
      `. Bericht: ${path.relative(root, path.join(outDir, 'report.md'))}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
