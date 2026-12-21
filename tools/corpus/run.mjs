// Korpus-Analyse (Bauplan 10, Schritt 1 und Bauplan 12): lädt die `main.js` der meistgeladenen
// Community-Plugins aus den GitHub-Releases ihrer Autoren und zählt, welche API sie nutzen.
//
// Aufruf: npm run corpus -- [--top 100] [--offline] [--refresh] [--out .cache/corpus]
//                           [--download-only]
//
// Mit --download-only lädt der Lauf nur herunter und schreibt statt der Analyse ein `report.json`
// mit IDs und Downloads, nach dem der Smoke-Test sortiert. So reicht der Speicher auch für alle
// rund 12.000 Plugins der Liste: `npm run corpus -- --top 100000 --download-only --out .cache/corpus-all`.
//
// Der Plugin-Code wird nur geparst, nie ausgeführt. `manifest.json` und `styles.css` landen daneben,
// damit der Smoke-Test (`npm run smoke`, Bauplan 10, Schritt 2) dieselben Plugins laden kann. Heruntergeladenes landet im Cache-Ordner
// (nicht im Repository); Plugins werden nicht in Mycel eingebündelt (Bauplan 2).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { analyzePlugin } from './analyze.mjs';
import { loadInstalledApiIndex } from './api-index.mjs';
import { rank, renderJson, renderMarkdown } from './report.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Plugin-Liste und Download-Zahlen aus dem öffentlichen Repository, aus dem auch Obsidian sie
 * liest (Bauplan 2). Das Verzeichnis community.obsidian.md wird nicht abgefragt (CONTRIBUTING.md).
 */
const RELEASES_BASE = 'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD';
const USER_AGENT = 'mycel-corpus-analysis';

/** @param {string} url @param {'json' | 'text'} kind */
async function download(url, kind) {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    redirect: 'follow',
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new HttpError(response.status, url);
  return kind === 'json' ? response.json() : response.text();
}

class HttpError extends Error {
  /** @param {number} status @param {string} url */
  constructor(status, url) {
    super(`HTTP ${status} für ${url}`);
    this.status = status;
  }
}

/**
 * Liest `file` aus dem Cache oder lädt `url` dorthin.
 * @param {string} file @param {string} url @param {{ offline: boolean, refresh: boolean }} mode
 */
async function cached(file, url, mode) {
  if (!mode.refresh) {
    const text = await readFile(file, 'utf8').catch(() => null);
    if (text !== null) return text;
  }
  if (mode.offline) throw new Error(`nicht im Cache: ${path.relative(root, file)}`);
  const text = /** @type {string} */ (await download(url, 'text'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  return text;
}

/**
 * Wie {@link cached}, aber für Release-Dateien, die fehlen dürfen (`styles.css`). Ein 404 wird als
 * leere Markierungsdatei `<name>.missing` gemerkt, damit spätere Läufe nicht erneut fragen.
 * Gibt `null` zurück, wenn es die Datei nicht gibt.
 * @param {string} file @param {string} url @param {{ offline: boolean, refresh: boolean }} mode
 */
async function cachedOptional(file, url, mode) {
  const marker = `${file}.missing`;
  if (!mode.refresh) {
    const text = await readFile(file, 'utf8').catch(() => null);
    if (text !== null) return text;
    if (
      await readFile(marker, 'utf8').then(
        () => true,
        () => false,
      )
    )
      return null;
  }
  if (mode.offline) return null;
  try {
    return await cached(file, url, { offline: false, refresh: true });
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 404) throw error;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(marker, '');
    return null;
  }
}

/**
 * Führt `task` für alle Einträge aus, höchstens `limit` gleichzeitig; Reihenfolge bleibt erhalten.
 * @template T, R
 * @param {readonly T[]} items @param {number} limit @param {(item: T) => Promise<R>} task
 */
async function mapLimited(items, limit, task) {
  /** @type {R[]} */
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(/** @type {T} */ (items[i]));
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * @typedef {{ id: string, name: string, repo: string }} ListedPlugin
 * @typedef {Record<string, { downloads?: number }>} PluginStats
 */

/**
 * Die `top` meistgeladenen Plugins, absteigend nach Downloads.
 * @param {readonly ListedPlugin[]} plugins @param {PluginStats} stats @param {number} top
 */
export function selectTopPlugins(plugins, stats, top) {
  return plugins
    .map((plugin) => ({ ...plugin, downloads: stats[plugin.id]?.downloads ?? 0 }))
    .sort((a, b) => b.downloads - a.downloads || a.id.localeCompare(b.id))
    .slice(0, top);
}

async function main() {
  const { values } = parseArgs({
    options: {
      top: { type: 'string', default: '100' },
      out: { type: 'string', default: '.cache/corpus' },
      offline: { type: 'boolean', default: false },
      refresh: { type: 'boolean', default: false },
      concurrency: { type: 'string', default: '6' },
      'download-only': { type: 'boolean', default: false },
    },
  });
  const top = Number.parseInt(values.top, 10);
  const concurrency = Number.parseInt(values.concurrency, 10);
  if (!(top > 0) || !(concurrency > 0))
    throw new Error('--top und --concurrency brauchen Zahlen > 0.');
  const outDir = path.resolve(root, values.out);
  const mode = { offline: values.offline, refresh: values.refresh };

  const downloadOnly = values['download-only'];
  const { index, version: apiVersion } = loadInstalledApiIndex();
  /** @type {ListedPlugin[]} */
  const plugins = JSON.parse(
    await cached(
      path.join(outDir, 'community-plugins.json'),
      `${RELEASES_BASE}/community-plugins.json`,
      mode,
    ),
  );
  /** @type {PluginStats} */
  const stats = JSON.parse(
    await cached(
      path.join(outDir, 'community-plugin-stats.json'),
      `${RELEASES_BASE}/community-plugin-stats.json`,
      mode,
    ),
  );

  const selected = selectTopPlugins(plugins, stats, top);
  console.log(
    `${downloadOnly ? 'Lade' : 'Analysiere'} ${selected.length} von ${plugins.length} Plugins …`,
  );

  const results = await mapLimited(selected, concurrency, async (plugin) => {
    const base = { id: plugin.id, name: plugin.name, downloads: plugin.downloads };
    try {
      if (!/^[\w.-]+\/[\w.-]+$/.test(plugin.repo))
        throw new Error(`ungültiges Repo "${plugin.repo}"`);
      if (!/^[\w.-]+$/.test(plugin.id)) throw new Error(`ungültige ID "${plugin.id}"`);
      const releaseUrl = `https://github.com/${plugin.repo}/releases/latest/download`;
      const pluginDir = path.join(outDir, 'plugins', plugin.id);
      const source = await cached(path.join(pluginDir, 'main.js'), `${releaseUrl}/main.js`, mode);
      // Nur für den Smoke-Test; die Analyse selbst braucht beides nicht.
      await Promise.all([
        cached(path.join(pluginDir, 'manifest.json'), `${releaseUrl}/manifest.json`, mode),
        cachedOptional(path.join(pluginDir, 'styles.css'), `${releaseUrl}/styles.css`, mode),
      ]).catch((/** @type {unknown} */ error) =>
        console.warn(`  ${plugin.id}: ${error instanceof Error ? error.message : error}`),
      );
      return downloadOnly ? base : { ...base, usage: analyzePlugin(source, index) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`  ${plugin.id}: ${message}`);
      return { ...base, error: message };
    }
  });

  if (downloadOnly) {
    await mkdir(outDir, { recursive: true });
    await writeFile(
      path.join(outDir, 'report.json'),
      `${JSON.stringify({ date: new Date().toISOString().slice(0, 10), plugins: results }, null, 2)}\n`,
    );
    const failed = results.filter((r) => r.error).length;
    console.log(`Fertig: ${results.length - failed} geladen, ${failed} fehlgeschlagen.`);
    return;
  }

  const ranking = rank(results);
  const date = new Date().toISOString().slice(0, 10);
  const ambiguous = (/** @type {string} */ key) => {
    const name = key.startsWith('.') ? key.slice(1) : key;
    if (!key.startsWith('.')) return false;
    return (
      index.nativeNames.has(name) ||
      [...index.members.values()].some((members) => members.has(name))
    );
  };
  await mkdir(outDir, { recursive: true });
  await writeFile(
    path.join(outDir, 'report.md'),
    renderMarkdown({ results, ranking, apiVersion, date, isAmbiguousGlobal: ambiguous }),
  );
  await writeFile(
    path.join(outDir, 'report.json'),
    renderJson({ results, ranking, apiVersion, date }),
  );
  const failed = results.filter((r) => r.error).length;
  console.log(
    `Fertig: ${results.length - failed} analysiert, ${failed} fehlgeschlagen. ` +
      `Bericht: ${path.relative(root, path.join(outDir, 'report.md'))}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
