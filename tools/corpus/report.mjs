// Fasst die Analyse vieler Plugins zu einem Ranking zusammen (Bauplan 10, Schritt 1): Was die
// meisten Plugins nutzen, wird zuerst implementiert.
import { isSyncApi, requiredTier, tierOfModule, TIERS } from './node-tiers.mjs';

/** @typedef {import('./analyze.mjs').PluginUsage} PluginUsage */
/** @typedef {keyof PluginUsage} Category */

/** Kategorien in Berichtsreihenfolge, mit Überschrift und Erklärung. */
export const CATEGORIES = /** @type {const} */ ([
  ['exports', 'Exporte von `obsidian`', 'Laufzeitwerte, die `require("obsidian")` liefern muss.'],
  [
    'members',
    'Eigenschaften erkannter API-Typen',
    'Erkannt am Eigenschaftsnamen davor, etwa `….vault.read` als `Vault.read`.',
  ],
  [
    'internals',
    'Nicht deklarierte Eigenschaften (Kandidaten für Stufe 3)',
    'Am erkannten Typ nicht in `obsidian.d.ts` (Bauplan 6.2). Enthält auch Fehlzuordnungen.',
  ],
  [
    'unknownExports',
    'Unbekannte Namen am Modul `obsidian`',
    'Nicht in den Typen; Interna oder wiederverwendete Bezeichner im minifizierten Code.',
  ],
  [
    'globals',
    'Globale Helfer und Erweiterungen',
    'Bauplan 6.3. Mit * markiert: Name gibt es auch nativ oder als API-Eigenschaft, Zahl unscharf.',
  ],
  ['modules', 'Weitere Module über `require`', 'Electron, Node, CodeMirror und Sonstiges.'],
  [
    'nodeApi',
    'Zugriffe auf Node und Electron',
    'Bis zum angerufenen Namen, etwa `fs.readFileSync`. Grundlage für die Node-Shim-Schicht ' +
      '(Plan Tauri 2, 3.2); Namen auf `Sync` brauchen den Sync-Kanal (3.3).',
  ],
  [
    'nodeGlobals',
    'Globale Node-Namen',
    '`Buffer`, `process` und Verwandte ohne `require`; die Shim-Schicht muss sie setzen.',
  ],
  ['risks', 'Hinweise für die Berechtigungsliste', 'Bauplan 6.4: Node-Zugriff und `eval`.'],
  ['icons', 'Icon-Namen', 'Literale an `setIcon`, `addRibbonIcon` und `icon:` (Bauplan 8.1).'],
]);

/**
 * @typedef {object} PluginResult
 * @property {string} id
 * @property {string} name
 * @property {number} downloads
 * @property {PluginUsage} [usage]
 * @property {string} [error]
 */

/**
 * @typedef {{ key: string, plugins: number, uses: number }} RankEntry
 * @typedef {Record<Category, RankEntry[]>} Ranking
 */

/**
 * Zählt je Kategorie, wie viele Plugins einen Namen nutzen und wie oft insgesamt.
 * @param {readonly PluginResult[]} results
 * @returns {Ranking}
 */
export function rank(results) {
  const ranking = /** @type {Ranking} */ ({});
  for (const [category] of CATEGORIES) {
    /** @type {Map<string, RankEntry>} */
    const entries = new Map();
    for (const { usage } of results) {
      for (const [key, count] of usage?.[category] ?? []) {
        const entry = entries.get(key) ?? { key, plugins: 0, uses: 0 };
        entry.plugins += 1;
        entry.uses += count;
        entries.set(key, entry);
      }
    }
    ranking[category] = [...entries.values()].sort(
      (a, b) => b.plugins - a.plugins || b.uses - a.uses || a.key.localeCompare(b.key),
    );
  }
  return ranking;
}

/**
 * @typedef {object} TierSummary
 * @property {string} tier Schlüssel aus `TIERS`
 * @property {string} label
 * @property {string} covers
 * @property {number} plugins Plugins, deren höchste benötigte Stufe diese ist
 * @property {number} cumulative Plugins, die mit allen Stufen bis hierher laufen würden
 */

/**
 * @typedef {object} NodeSummary
 * @property {number} analyzed
 * @property {TierSummary[]} tiers
 * @property {number} syncPlugins Plugins mit mindestens einem synchronen Node- oder Electron-Aufruf
 * @property {RankEntry[]} syncApis die synchronen Namen, häufigste zuerst
 * @property {number} globalsOnly Plugins ohne Node-Modul, die aber `Buffer`, `process` oder
 *   `global` nutzen; die Shim-Schicht muss diese Namen setzen, auch wenn die Stufe „A“ lautet
 * @property {number} dynamicRequire Plugins mit `require(<Ausdruck>)`; ihr Bedarf ist unbekannt
 * @property {RankEntry[]} openModules Node-Module, die der Plan nicht einordnet
 */

/**
 * Wie viele Plugins welche Stufe der Node-Shim-Schicht brauchen. Die Stufe eines Plugins ist die
 * höchste seiner `require`-Ziele; „kumulativ“ sagt, wie viele Plugins laufen, wenn alle Stufen bis
 * dahin gebaut sind.
 * @param {readonly PluginResult[]} results
 * @param {Ranking} ranking
 * @returns {NodeSummary}
 */
export function summarizeNode(results, ranking) {
  const analyzed = results.filter((r) => r.usage);
  /** @type {Map<string, number>} */
  const perTier = new Map();
  for (const { usage } of analyzed) {
    const tier = requiredTier(usage?.modules.keys() ?? []);
    perTier.set(tier, (perTier.get(tier) ?? 0) + 1);
  }
  let cumulative = 0;
  const tiers = TIERS.map(([tier, label, covers]) => {
    const plugins = perTier.get(tier) ?? 0;
    cumulative += plugins;
    return { tier, label, covers, plugins, cumulative };
  });
  const syncApis = ranking.nodeApi.filter((entry) => isSyncApi(entry.key));
  const syncPlugins = analyzed.filter(({ usage }) =>
    [...(usage?.nodeApi.keys() ?? [])].some(isSyncApi),
  ).length;
  const globalsOnly = analyzed.filter(
    ({ usage }) =>
      requiredTier(usage?.modules.keys() ?? []) === 'none' &&
      ((usage?.nodeGlobals.size ?? 0) > 0 || (usage?.nodeApi.size ?? 0) > 0),
  ).length;
  const dynamicRequire = analyzed.filter(({ usage }) =>
    usage?.risks.has('require(dynamisch)'),
  ).length;
  const openModules = ranking.modules.filter((entry) => tierOfModule(entry.key) === 'open');
  return {
    analyzed: analyzed.length,
    tiers,
    syncPlugins,
    syncApis,
    globalsOnly,
    dynamicRequire,
    openModules,
  };
}

/**
 * Abschnitt „Node-Shim-Stufen“ als Markdown-Zeilen.
 * @param {NodeSummary} summary
 */
function renderNodeSummary(summary) {
  const lines = [
    '',
    '## Stufen der Node-Shim-Schicht',
    '',
    'Plan „Umstieg auf Tauri 2“, 3.2: Plugins laufen ohne Node, wenn Mycel die Module nachbaut, ' +
      'die sie anfordern. Jedes Plugin steht bei der **höchsten** Stufe, die es braucht; ' +
      '**kumulativ** zählt, wie viele Plugins laufen, sobald alle Stufen bis zu dieser Zeile ' +
      'gebaut sind. Die Reihenfolge ist die des Plans.',
    '',
    '| Stufe | Inhalt | Plugins | kumulativ |',
    '| --- | --- | ---: | ---: |',
  ];
  for (const { label, covers, plugins, cumulative } of summary.tiers) {
    lines.push(
      `| ${label} | ${cell(covers)} | ${plugins} | ${cumulative} von ${summary.analyzed} |`,
    );
  }
  lines.push(
    '',
    `**Synchrone Aufrufe** (Plan 3.3): ${summary.syncPlugins} von ${summary.analyzed} Plugins rufen ` +
      'mindestens eine Node- oder Electron-Funktion auf `Sync` auf. Diese Plugins hängen vom ' +
      'Ergebnis des Spikes S1 ab.',
  );
  lines.push(
    '',
    `**Globale Node-Namen ohne Modul:** ${summary.globalsOnly} Plugins brauchen kein Modul, ` +
      'nutzen aber `Buffer`, `process` oder `global`. Ein Teil davon prüft nur, ob der Name ' +
      'existiert (`typeof process`); die Shim-Schicht sollte sie trotzdem setzen.',
    '',
    `**Dynamisches \`require\`:** ${summary.dynamicRequire} Plugins rufen \`require\` mit einem ` +
      'berechneten Namen auf; ihr Bedarf lässt sich statisch nicht bestimmen.',
  );
  if (summary.openModules.length > 0) {
    const names = summary.openModules.map((e) => `\`${cell(e.key)}\` (${e.plugins})`).join(', ');
    lines.push('', `**Nicht eingeordnete Node-Module:** ${names}.`);
  }
  if (summary.syncApis.length > 0) {
    lines.push('', '| Synchroner Aufruf | Plugins | Aufrufe |', '| --- | ---: | ---: |');
    for (const entry of summary.syncApis.slice(0, 20)) {
      lines.push(`| \`${cell(entry.key)}\` | ${entry.plugins} | ${entry.uses} |`);
    }
  }
  return lines;
}

/** @param {string} text */
function cell(text) {
  return text.replaceAll('|', '\\|');
}

/**
 * Bericht als Markdown.
 * @param {object} input
 * @param {readonly PluginResult[]} input.results
 * @param {Ranking} input.ranking
 * @param {string} input.apiVersion Version des Pakets `obsidian`
 * @param {string} input.date ISO-Datum der Analyse
 * @param {(key: string) => boolean} [input.isAmbiguousGlobal]
 * @param {number} [input.limit] Zeilen je Tabelle
 */
export function renderMarkdown({
  results,
  ranking,
  apiVersion,
  date,
  isAmbiguousGlobal = () => false,
  limit = 80,
}) {
  const analyzed = results.filter((r) => r.usage);
  const failed = results.filter((r) => r.error);
  const lines = [
    '# Korpus-Analyse: API-Nutzung der meistgeladenen Plugins',
    '',
    `Stand ${date}. Spezifikation: \`obsidian\` ${apiVersion}. ` +
      `${analyzed.length} von ${results.length} Plugins analysiert. ` +
      'Erzeugt von `npm run corpus` (Bauplan 10, Schritt 1); nicht von Hand bearbeiten.',
    '',
    'Die Spalte **Plugins** zählt, wie viele Plugins einen Namen mindestens einmal nutzen; ' +
      '**Aufrufe** summiert alle Fundstellen. Die Zählung beruht auf Eigenschaftsnamen im ' +
      'minifizierten Code und ist eine Schätzung, kein Beweis.',
  ];

  lines.push(...renderNodeSummary(summarizeNode(results, ranking)));

  for (const [category, title, note] of CATEGORIES) {
    const entries = ranking[category];
    lines.push('', `## ${title}`, '', note, '');
    if (entries.length === 0) {
      lines.push('Keine Funde.');
      continue;
    }
    lines.push('| Name | Plugins | Aufrufe |', '| --- | ---: | ---: |');
    for (const entry of entries.slice(0, limit)) {
      const marker = category === 'globals' && isAmbiguousGlobal(entry.key) ? ' *' : '';
      lines.push(`| \`${cell(entry.key)}\`${marker} | ${entry.plugins} | ${entry.uses} |`);
    }
    if (entries.length > limit) {
      lines.push('', `… und ${entries.length - limit} weitere, siehe \`report.json\`.`);
    }
  }

  lines.push('', '## Plugins', '', '| Plugin | Downloads | Ergebnis |', '| --- | ---: | --- |');
  for (const result of results) {
    const outcome = result.error ? `Fehler: ${cell(result.error)}` : 'analysiert';
    lines.push(`| ${cell(result.name)} (\`${result.id}\`) | ${result.downloads} | ${outcome} |`);
  }
  if (failed.length > 0) {
    lines.push('', `${failed.length} Plugin(s) ließen sich nicht laden oder parsen.`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Bericht als JSON: Ranking vollständig, je Plugin die Rohzählung.
 * @param {object} input
 * @param {readonly PluginResult[]} input.results
 * @param {Ranking} input.ranking
 * @param {string} input.apiVersion
 * @param {string} input.date
 */
export function renderJson({ results, ranking, apiVersion, date }) {
  const plugins = results.map(({ id, name, downloads, usage, error }) => ({
    id,
    name,
    downloads,
    ...(error ? { error } : {}),
    ...(usage
      ? {
          usage: Object.fromEntries(
            Object.entries(usage).map(([category, map]) => [category, Object.fromEntries(map)]),
          ),
        }
      : {}),
  }));
  const node = summarizeNode(results, ranking);
  return `${JSON.stringify({ date, apiVersion, node, ranking, plugins }, null, 2)}\n`;
}
