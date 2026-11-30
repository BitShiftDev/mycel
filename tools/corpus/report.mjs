// Fasst die Analyse vieler Plugins zu einem Ranking zusammen (Bauplan 10, Schritt 1): Was die
// meisten Plugins nutzen, wird zuerst implementiert.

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
  return `${JSON.stringify({ date, apiVersion, ranking, plugins }, null, 2)}\n`;
}
