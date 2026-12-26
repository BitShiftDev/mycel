// Smoke-Test über die Community-Plugins aus der Korpus-Analyse (Bauplan 10, Schritt 2): startet
// die gebaute App je Plugin einmal, aktiviert genau dieses Plugin und schreibt Quote, fehlende
// Symbole und Fehlermeldungen nach `.cache/smoke/`.
//
// Aufruf: npm run smoke -- [--plugins .cache/corpus/plugins] [--only id,id] [--top 100]
//                          [--concurrency 2] [--timeout 60000] [--settle 750] [--out .cache/smoke]
//                          [--headless] [--resume] [--deep] [--new-design] [--offline]
//                          [--strict 85]
//
// --headless zeichnet ohne Bildschirm (`--ozone-platform=headless`), sodass nicht hundert Fenster
// nacheinander aufgehen und der Lauf auch auf Rechnern ohne Desktop geht.
//
// Mit --resume speichert der Lauf jedes Ergebnis sofort in `results.jsonl` und überspringt beim
// nächsten Aufruf, was dort schon steht. So lassen sich auch alle rund 12.000 Plugins der Liste
// über mehrere Stunden und Abbrüche hinweg testen (`npm run corpus -- --top 100000 --download-only`).
//
// Mit --deep führt der Lauf auch jeden Befehl aus (`deep.mjs`), jedes Plugin darf dann 180 statt
// 60 Sekunden brauchen.
//
// Mit --new-design laufen die Plugins in der neuen Oberfläche statt in der klassischen.
//
// Mit --offline läuft alles ohne Netz, ohne Umgebungsvariablen und unsichtbar unter Xvfb
// (`offline.mjs`, nur Linux). So gemessen sind Quoten verschiedener Rechner vergleichbar.
//
// Mit --strict 85 endet der Lauf mit einem Fehler, wenn weniger als 85 % der ausgewählten Plugins
// bestehen; übersprungene zählen dabei als nicht bestanden.
//
// Mit --report-only startet nichts: report.md und report.json entstehen neu aus den Rohdaten
// des letzten Laufs in --out, etwa nach einer Änderung an der Auswertung.
//
// Achtung: Dabei läuft fremder Plugin-Code mit vollem Node-Zugriff, wie in Obsidian auch. Jeder
// Lauf nutzt ein frisches Profil und einen Vault im Temp-Ordner, das echte Profil bleibt unberührt.
import { existsSync, readFileSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  parseReportJson,
  renderJson,
  renderMarkdown,
  STATUS_LABELS,
  strictProblem,
  summarize,
} from './report.mjs';
import { loadInstalledApiIndex } from '../corpus/api-index.mjs';
import { isIsolated, runOffline } from './offline.mjs';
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

/**
 * Alle Namen aus `obsidian.d.ts`: Exporte, Mitglieder der Klassen und Interfaces, globale Helfer.
 * Damit trennt die Auswertung fehlende öffentliche API von undokumentierten Interna.
 */
function publicApi() {
  const { index } = loadInstalledApiIndex();
  const names = new Set([
    ...index.exports.keys(),
    ...[...index.members.values()].flatMap((members) => [...members]),
    ...index.globalFunctions,
    ...index.globalMembers.keys(),
    ...[...index.staticMembers.values()].flatMap((members) => [...members]),
  ]);
  return { names, appMembers: new Set(index.members.get('App') ?? []) };
}

/**
 * Liest `main.js` eines Plugins aus `pluginsDir` nach seiner ID; die Ordner der Korpus-Analyse
 * heißen wie die IDs der Plugin-Liste. Fehlt die Datei, gibt es `null`.
 * @param {string} pluginsDir
 */
function pluginSources(pluginsDir) {
  return (/** @type {string} */ id) => {
    if (!/^[\w.-]+$/.test(id)) return null;
    try {
      return readFileSync(path.join(pluginsDir, id, 'main.js'), 'utf8');
    } catch {
      return null;
    }
  };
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
      timeout: { type: 'string' },
      settle: { type: 'string', default: '750' },
      'report-only': { type: 'boolean', default: false },
      headless: { type: 'boolean', default: false },
      resume: { type: 'boolean', default: false },
      deep: { type: 'boolean', default: false },
      'new-design': { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false },
      strict: { type: 'string' },
    },
  });
  const strict = values.strict === undefined ? null : Number(values.strict);
  if (strict !== null && !(strict > 0 && strict <= 100)) {
    throw new Error('--strict braucht eine Quote in Prozent, etwa `--strict 85`.');
  }
  const outDir = path.resolve(root, values.out);
  if (values['report-only']) {
    const { meta, results, baseline } = parseReportJson(
      await readFile(path.join(outDir, 'report.json'), 'utf8'),
    );
    const sourceOf = pluginSources(path.resolve(root, meta.source));
    const summary = summarize(results, baseline, { api: publicApi(), sourceOf });
    await writeReport(outDir, summary, meta);
    checkQuota(summary, strict);
    return;
  }
  const concurrency = Number.parseInt(values.concurrency, 10);
  // Der Tiefentest führt bei Excalidraw rund 80 Befehle aus, die meisten in einer frischen Zeichnung.
  const timeoutMs = Number.parseInt(values.timeout ?? (values.deep ? '180000' : '60000'), 10);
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

  if (values.offline && !isIsolated()) {
    const self = [process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)];
    process.exitCode = await runOffline(self, { headless: values.headless });
    return;
  }

  const electronArgs = [
    ...(values.headless
      ? ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000']
      : []),
    // Chromium startet als root nur ohne Sandbox, etwa in Containern.
    ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
  ];
  const options = {
    root,
    timeoutMs,
    settleMs,
    electronArgs,
    deep: values.deep,
    newDesign: values['new-design'],
  };
  const journal = values.resume ? await openJournal(outDir) : null;
  /** @type {string[]} */
  let baseline;
  if (journal?.baseline) {
    baseline = journal.baseline;
    console.log(`Grundlinie aus results.jsonl: ${baseline.length} Konsolenfehler ohne Plugin.`);
  } else {
    console.log('Grundlinie ohne Plugin …');
    baseline = await runBaseline(options);
    console.log(`  ${baseline.length} Konsolenfehler ohne Plugin.`);
    await journal?.write({ baseline });
  }

  const pending = journal
    ? selected.filter((plugin) => !journal.done.has(plugin.folder))
    : selected;
  if (journal) console.log(`${selected.length - pending.length} Plugins schon in results.jsonl.`);
  console.log(`Teste ${pending.length} Plugins, ${concurrency} gleichzeitig …`);
  let done = 0;
  const fresh = await mapLimited(pending, concurrency, async (plugin) => {
    const result = await smokeTestPlugin(path.join(pluginsDir, plugin.folder), options);
    const outcome = result.skipped
      ? `übersprungen (${result.skipped})`
      : result.timedOut
        ? 'Zeitüberschreitung'
        : result.loaded
          ? `geladen, ${result.errors.length} Konsolenfehler`
          : `nicht geladen: ${result.loadError}`;
    done++;
    console.log(`  [${done}/${pending.length}] ${result.id}: ${outcome}`);
    const entry =
      plugin.downloads === undefined ? result : { ...result, downloads: plugin.downloads };
    await journal?.write({ folder: plugin.folder, result: entry });
    return entry;
  });
  // In der Reihenfolge der Auswahl, auch wenn ein Teil aus einem früheren Lauf stammt.
  const byFolder = new Map(pending.map((plugin, i) => [plugin.folder, fresh[i]]));
  const results = selected.flatMap((plugin) => {
    const result = byFolder.get(plugin.folder) ?? journal?.done.get(plugin.folder);
    return result ? [result] : [];
  });

  const summary = summarize(results, baseline, {
    api: publicApi(),
    sourceOf: pluginSources(pluginsDir),
  });
  const meta = {
    date: new Date().toISOString().slice(0, 10),
    apiVersion: await compatApiVersion(),
    source: pluginsDir.startsWith(root) ? path.relative(root, pluginsDir) : pluginsDir,
    ...(values.offline ? { offline: true } : {}),
  };
  await writeReport(outDir, summary, meta);
  checkQuota(summary, strict);
}

/**
 * Setzt den Exit-Code, wenn die Quote unter `minimum` Prozent liegt.
 * @param {ReturnType<typeof summarize>} summary
 * @param {number | null} minimum
 */
function checkQuota(summary, minimum) {
  const problem = minimum === null ? null : strictProblem(summary, minimum);
  if (problem === null) return;
  console.error(problem);
  process.exitCode = 1;
}

/**
 * Liest `results.jsonl` aus `outDir` (Grundlinie und fertige Plugins) und hängt neue Zeilen an.
 * Eine abgeschnittene letzte Zeile, etwa nach einem Abbruch beim Schreiben, fällt weg.
 * @param {string} outDir
 */
async function openJournal(outDir) {
  const file = path.join(outDir, 'results.jsonl');
  await mkdir(outDir, { recursive: true });
  const text = await readFile(file, 'utf8').catch(() => '');
  /** @type {string[] | null} */
  let baseline = null;
  /** @type {Map<string, import('./smoke.mjs').SmokeResult>} */
  const done = new Map();
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (Array.isArray(entry.baseline)) baseline = entry.baseline;
    else if (typeof entry.folder === 'string' && entry.result) done.set(entry.folder, entry.result);
  }
  return {
    baseline,
    done,
    /** @param {unknown} entry */
    write: (entry) => appendFile(file, `${JSON.stringify(entry)}\n`),
  };
}

/**
 * @param {string} outDir
 * @param {ReturnType<typeof summarize>} summary
 * @param {import('./report.mjs').ReportMeta} meta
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
