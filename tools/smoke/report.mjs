// Auswertung des Smoke-Tests (Bauplan 10, Schritt 2): Status je Plugin, Quote, fehlende Symbole
// und häufige Fehlermeldungen als Markdown und JSON. Reine Funktionen, ohne Electron testbar.
import { CAUSES, ENVIRONMENT_CAUSES, NO_API, pluginCauses } from './causes.mjs';

/**
 * @typedef {import('./smoke.mjs').SmokeResult} SmokeResult
 * @typedef {{ date: string, apiVersion: string, source: string, offline?: boolean }} ReportMeta
 *   `offline`: Der Lauf hatte kein Netz (`--offline`)
 * @typedef {'passed' | 'not-loaded' | 'view-errors' | 'console-errors' | 'timeout' | 'skipped'} SmokeStatus
 */

/** Beschriftung je Status, in der Reihenfolge des Berichts. */
export const STATUS_LABELS = /** @type {const} */ ({
  passed: 'Bestanden',
  'not-loaded': 'Nicht geladen',
  'view-errors': 'Views öffnen nicht',
  'console-errors': 'Konsolenfehler',
  timeout: 'Zeitüberschreitung',
  skipped: 'Übersprungen',
});

/** Längste Meldung in Tabellen; der volle Text steht in `report.json`. */
const MAX_MESSAGE = 160;

/**
 * Erste Zeile einer Fehlermeldung, ohne Stacktrace und Fundstellen. Gleiche Fehler verschiedener
 * Plugins fallen so zusammen.
 * @param {string} message
 * @param {string} [pluginId]
 */
export function normalizeMessage(message, pluginId) {
  const line = (message.split('\n').find((part) => part.trim() !== '') ?? '')
    .trim()
    .replace(/(?:file:\/\/|app:\/\/|plugin:)[^\s)]*?:\d+(?::\d+)?/g, '<ort>')
    .replace(/\s+/g, ' ');
  return pluginId ? line.split(pluginId).join('<plugin>') : line;
}

/**
 * Fehler, die schon ohne Plugin auftreten, fallen weg; Folgemeldungen des Ladefehlers auch, weil
 * er selbst schon im Ergebnis steht.
 * @param {SmokeResult} result
 * @param {ReadonlySet<string>} baseline normalisierte Meldungen der Grundlinie
 */
export function pluginErrors(result, baseline) {
  return result.errors.filter((error) => {
    const normalized = normalizeMessage(error.message);
    if (baseline.has(normalized)) return false;
    return !(result.loadError && error.message.includes(result.loadError));
  });
}

/**
 * @param {SmokeResult} result
 * @param {ReadonlySet<string>} baseline
 * @returns {SmokeStatus}
 */
export function classify(result, baseline) {
  if (result.skipped) return 'skipped';
  if (result.timedOut) return 'timeout';
  if (!result.loaded) return 'not-loaded';
  if (result.views.some((view) => !view.ok)) return 'view-errors';
  if (pluginErrors(result, baseline).length > 0) return 'console-errors';
  return 'passed';
}

/**
 * Namen aus Fehlermeldungen, die auf Lücken in Mycel deuten: ausdrücklich nicht unterstützte
 * Symbole und fehlende Module (Kompatibilitätsschicht), benannte Importe, die es nicht gibt
 * (`(0 , x.requestUrl) is not a function`, so ruft esbuild Importe auf), fehlende globale Namen
 * (`moment is not defined`) sowie Eigenschaften, an denen Plugins scheitern (`reading 'x'`,
 * `x is not a function`), Kandidaten für Stufe 3 (Bauplan 6.2).
 *
 * Die Symbolliste des Loaders allein reicht nicht: Gebündelte Plugins kopieren beim Import nur
 * vorhandene Namen, fehlende fragen sie nie beim Modul ab.
 * @param {readonly string[]} messages
 */
export function extractGaps(messages) {
  /** @type {Set<string>} */
  const symbols = new Set();
  /** @type {Set<string>} */
  const modules = new Set();
  /** @type {Set<string>} */
  const properties = new Set();
  /** @type {Set<string>} */
  const globals = new Set();
  for (const message of messages) {
    for (const match of message.matchAll(/"([^"]+)" wird von Mycel noch nicht unterstützt/g)) {
      symbols.add(/** @type {string} */ (match[1]));
    }
    for (const match of message.matchAll(/verlangt Modul "([^"]+)"/g)) {
      modules.add(/** @type {string} */ (match[1]));
    }
    for (const match of message.matchAll(
      /\(0\s*,\s*[\w$]+\.([\w$]+)\) is not a (?:function|constructor)/g,
    )) {
      symbols.add(/** @type {string} */ (match[1]));
    }
    for (const match of message.matchAll(/ReferenceError: ([\w$]+) is not defined/g)) {
      globals.add(/** @type {string} */ (match[1]));
    }
    for (const match of message.matchAll(/\(reading '([^']+)'\)/g)) {
      properties.add(/** @type {string} */ (match[1]));
    }
    for (const match of message.matchAll(/([\w$.]+) is not a (?:function|constructor)/g)) {
      properties.add(/** @type {string} */ (match[1]).split('.').slice(-1)[0] ?? '');
    }
  }
  properties.delete('');
  return {
    symbols: [...symbols],
    modules: [...modules],
    globals: [...globals],
    properties: [...properties],
  };
}

/**
 * Zählt je Name, wie viele Plugins betroffen sind, absteigend.
 * @param {Iterable<{ id: string, names: Iterable<string> }>} entries
 * @returns {{ name: string, plugins: string[] }[]}
 */
function countByName(entries) {
  /** @type {Map<string, Set<string>>} */
  const byName = new Map();
  for (const { id, names } of entries) {
    for (const name of names) {
      const plugins = byName.get(name) ?? new Set();
      plugins.add(id);
      byName.set(name, plugins);
    }
  }
  return [...byName]
    .map(([name, plugins]) => ({ name, plugins: [...plugins].sort() }))
    .sort((a, b) => b.plugins.length - a.plugins.length || a.name.localeCompare(b.name));
}

/**
 * Fasst alle Ergebnisse zusammen.
 * @param {readonly SmokeResult[]} results
 * @param {readonly string[]} baselineErrors Meldungen der Grundlinie ohne Plugin
 * @param {{
 *   api?: import('./causes.mjs').PublicApi,
 *   sourceOf?: (id: string) => string | null,
 * }} [options] `api`: Namen aus `obsidian.d.ts`, damit die Fehlerursachen öffentliche API von
 *   Interna trennen; `sourceOf`: `main.js` eines Plugins, um Fundstellen im Stacktrace zu lesen
 */
export function summarize(results, baselineErrors, options = {}) {
  const api = options.api ?? NO_API;
  const baseline = new Set(baselineErrors.map((message) => normalizeMessage(message)));
  const plugins = results.map((result) => {
    const errors = pluginErrors(result, baseline);
    const messages = [
      ...(result.loadError ? [result.loadError] : []),
      ...result.views.flatMap((view) => (view.error ? [view.error] : [])),
      ...errors.map((error) => error.message),
    ];
    const gaps = extractGaps(messages);
    const status = classify(result, baseline);
    return {
      ...result,
      status,
      causes:
        status === 'passed' || status === 'skipped'
          ? { main: null, all: [] }
          : pluginCauses(
              { ...result, pluginErrors: errors },
              api,
              options.sourceOf?.(result.id) ?? null,
            ),
      pluginErrors: errors,
      gaps: { ...gaps, symbols: [...new Set([...result.missingSymbols, ...gaps.symbols])] },
      messages: [...new Set(messages.map((message) => normalizeMessage(message, result.id)))],
    };
  });

  /** @type {Record<SmokeStatus, number>} */
  const counts = {
    passed: 0,
    'not-loaded': 0,
    'view-errors': 0,
    'console-errors': 0,
    timeout: 0,
    skipped: 0,
  };
  for (const plugin of plugins) counts[plugin.status]++;
  const tested = plugins.length - counts.skipped;
  const loaded = plugins.filter((plugin) => plugin.loaded && plugin.status !== 'skipped').length;

  return {
    tested,
    counts,
    causes: summarizeCauses(plugins),
    loaded,
    passRate: tested > 0 ? counts.passed / tested : 0,
    loadRate: tested > 0 ? loaded / tested : 0,
    plugins,
    missingSymbols: countByName(plugins.map((p) => ({ id: p.id, names: p.gaps.symbols }))),
    missingModules: countByName(plugins.map((p) => ({ id: p.id, names: p.gaps.modules }))),
    missingGlobals: countByName(plugins.map((p) => ({ id: p.id, names: p.gaps.globals }))),
    failingProperties: countByName(plugins.map((p) => ({ id: p.id, names: p.gaps.properties }))),
    messages: countByName(
      plugins.filter((p) => p.status !== 'skipped').map((p) => ({ id: p.id, names: p.messages })),
    ),
    probed: plugins.some((plugin) => plugin.deep)
      ? countByName(plugins.map((p) => ({ id: p.id, names: p.deep?.missing ?? [] })))
      : null,
    baseline: [...baseline],
  };
}

/**
 * Meldung, wenn weniger als `minimum` Prozent der Plugins bestehen, sonst `null`. Anders als die
 * Quote im Bericht zählt sie übersprungene mit: Fehlt nach einem gescheiterten Download die Hälfte,
 * soll der Rest das Ziel nicht allein erreichen.
 * @param {Pick<ReturnType<typeof summarize>, 'counts' | 'plugins'>} summary
 * @param {number} minimum
 */
export function strictProblem({ counts, plugins }, minimum) {
  if (plugins.length > 0 && counts.passed * 100 >= minimum * plugins.length) return null;
  const skipped = counts.skipped > 0 ? `, ${counts.skipped} übersprungen` : '';
  return (
    `Ziel verfehlt: ${counts.passed} von ${plugins.length} Plugins bestanden${skipped}, ` +
    `verlangt sind ${minimum} %.`
  );
}

/**
 * Je Ursache: Plugins, bei denen sie die Hauptursache ist, und alle betroffenen. Dazu, wie viele
 * Plugins nur an der Testumgebung scheitern (Internet, externe Dienste, Einrichtung).
 * @param {readonly { id: string, status: SmokeStatus, causes: ReturnType<typeof pluginCauses>, messages: string[] }[]} plugins
 */
function summarizeCauses(plugins) {
  const failed = plugins.filter((p) => p.status !== 'passed' && p.status !== 'skipped');
  const rows = /** @type {(keyof typeof CAUSES)[]} */ (Object.keys(CAUSES)).map((cause) => ({
    cause,
    main: failed.filter((p) => p.causes.main === cause).map((p) => p.id),
    all: failed.filter((p) => p.causes.all.includes(cause)).map((p) => p.id),
  }));
  const environmentOnly = failed
    .filter(
      (p) => p.causes.all.length > 0 && p.causes.all.every((c) => ENVIRONMENT_CAUSES.includes(c)),
    )
    .map((p) => p.id);
  return { rows, environmentOnly };
}

/** @param {string} text */
function cell(text) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const short = flat.length > MAX_MESSAGE ? `${flat.slice(0, MAX_MESSAGE - 1)}…` : flat;
  return short.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

/** @param {number} value */
const percent = (value) => `${(value * 100).toFixed(0)} %`;

/** @param {readonly string[]} ids @param {number} [max] */
function pluginList(ids, max = 5) {
  const shown = ids.slice(0, max).map((id) => `\`${id}\``);
  return ids.length > max ? `${shown.join(', ')} … (+${ids.length - max})` : shown.join(', ');
}

/**
 * @param {string} title
 * @param {string} intro
 * @param {{ name: string, plugins: string[] }[]} rows
 * @param {string} column
 * @param {(name: string) => string} [format]
 */
function countTable(title, intro, rows, column, format = (name) => `\`${cell(name)}\``) {
  const lines = [`## ${title}`, '', intro, ''];
  if (rows.length === 0) return [...lines, 'Keine.', ''];
  lines.push(`| ${column} | Plugins | Betroffen |`, '| --- | ---: | --- |');
  for (const row of rows) {
    lines.push(`| ${format(row.name)} | ${row.plugins.length} | ${pluginList(row.plugins)} |`);
  }
  return [...lines, ''];
}

/** @param {ReturnType<typeof summarize>} summary */
function causesSection(summary) {
  const failed = summary.tested - summary.counts.passed;
  const lines = [
    '## Fehlerursachen',
    '',
    `Je nicht bestandenem Plugin (${failed}) die Hauptursache, dazu, wie viele Plugins die Ursache ` +
      'überhaupt zeigen. Zugeordnet nach dem Wortlaut der Meldungen (`tools/smoke/causes.mjs`), ' +
      'also eine Schätzung. Die Hauptursache ist die erste in dieser Tabelle, die beim Plugin vorkommt.',
    '',
  ];
  if (failed === 0) return [...lines, 'Keine.', ''];
  lines.push(
    '| Ursache | Hauptursache | betroffen | Beispiele | Bedeutung |',
    '| --- | ---: | ---: | --- | --- |',
  );
  for (const row of summary.causes.rows) {
    if (row.all.length === 0) continue;
    const info = CAUSES[row.cause];
    lines.push(
      `| ${info.label} | ${row.main.length} | ${row.all.length} | ${pluginList(row.main.length > 0 ? row.main : row.all, 3)} | ${cell(info.hint)} |`,
    );
  }
  const environment = summary.causes.environmentOnly.length;
  lines.push(
    '',
    `${environment} Plugins scheitern nur an der Testumgebung (Internet, externe Dienste, ` +
      `Einrichtung); ohne sie läge die Quote ` +
      `bei ${percent(summary.tested > 0 ? (summary.counts.passed + environment) / summary.tested : 0)}.`,
    '',
  );
  return lines;
}

/**
 * Jede View, die der Test nicht leer geöffnet hat, sondern mit Daten aus `view-states.mjs`. So
 * bleibt sichtbar, wo er nachhilft und welche Plugins mit dieser Hilfe bestehen.
 * @param {ReturnType<typeof summarize>} summary
 */
function givenSection(summary) {
  const lines = [
    '## Views mit vorgegebenen Daten',
    '',
    'Diese Views öffnet das Plugin selbst nie leer. Der Test gibt ihnen dieselben Felder mit, mit ' +
      'Werten aus dem Test-Vault (`tools/smoke/view-states.mjs`). „Gelesen in“ nennt die Fassung ' +
      'des Plugins, aus der sie stammen; weicht die getestete ab, können sie veraltet sein.',
    '',
  ];
  const rows = summary.plugins.flatMap((plugin) =>
    plugin.views.flatMap((view) => (view.given ? [{ plugin, view, given: view.given }] : [])),
  );
  if (rows.length === 0) return [...lines, 'Keine.', ''];
  lines.push(
    '| Plugin | Getestet | Gelesen in | View | Ergebnis | Stelle im Plugin | Daten |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const { plugin, view, given } of rows) {
    lines.push(
      `| \`${plugin.id}\` | ${cell(plugin.version ?? '?')} | ${cell(given.version)} | ` +
        `\`${cell(view.type)}\` | ${view.ok ? 'öffnet' : 'öffnet nicht'} | ${cell(given.source)} | ` +
        `${cell(JSON.stringify(given.state))} |`,
    );
  }
  return [...lines, ''];
}

/**
 * Je Plugin, wie viele Befehle im Tiefentest anliefen, und jeder, der es nicht tat, mit Grund.
 * @param {ReturnType<typeof summarize>} summary
 */
function commandsSection(summary) {
  const deep = summary.plugins.flatMap((plugin) =>
    plugin.deep && plugin.deep.commands.length > 0 ? [{ plugin, deep: plugin.deep }] : [],
  );
  if (deep.length === 0) return [];
  const all = deep.flatMap(({ deep: { commands } }) => commands);
  const lines = [
    '## Befehle im Tiefentest',
    '',
    `**${all.filter((c) => c.ran).length} von ${all.length} Befehlen laufen an.** Ein Befehl läuft ` +
      'in der Startnotiz, außer er braucht etwa eine Tabelle oder eine Zeichnung; dann öffnet der ' +
      'Test die Notiz aus `tools/smoke/command-notes.mjs`. „Ausgenommen“ sind Befehle, die auch ' +
      'dort nicht anlaufen können. Dass ein Befehl anläuft, heißt nicht, dass er fehlerfrei ist; ' +
      'seine Fehler stehen in `report.json`.',
    '',
    '| Plugin | Getestet | Notizen für | Angelaufen | In eigener Notiz | Ausgenommen | Offen |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
  ];
  for (const { plugin, deep: result } of deep) {
    const { commands } = result;
    const stopped = commands.filter((c) => !c.ran);
    const exempt = stopped.filter((c) => c.exempt !== undefined).length;
    lines.push(
      `| \`${plugin.id}\` | ${cell(plugin.version ?? '?')} | ${cell(result.notesVersion ?? '–')} | ` +
        `${commands.length - stopped.length}/${commands.length} | ` +
        `${commands.filter((c) => c.file !== undefined).length} | ${exempt} | ${stopped.length - exempt} |`,
    );
  }
  lines.push('');
  // Auch Ausnahmen, die doch anlaufen: Dann ist der Eintrag überholt.
  const listed = deep.flatMap(({ deep: { commands } }) =>
    commands.filter((c) => !c.ran || c.exempt !== undefined),
  );
  if (listed.length === 0) return lines;
  lines.push('| Befehl | Notiz | Ergebnis | Grund |', '| --- | --- | --- | --- |');
  for (const command of listed) {
    const outcome = command.ran
      ? 'läuft an, Ausnahme überholt'
      : command.exempt === undefined
        ? 'läuft nicht an'
        : 'ausgenommen';
    lines.push(
      `| \`${cell(command.id)}\` | ${cell(command.file ?? 'Start.md')} | ${outcome} | ` +
        `${cell(command.problem ?? command.exempt ?? (command.notices.join(' ') || '–'))} |`,
    );
  }
  return [...lines, ''];
}

/**
 * @param {ReturnType<typeof summarize>} summary
 * @param {ReportMeta} meta
 */
export function renderMarkdown(summary, meta) {
  const assisted = summary.plugins
    .filter((plugin) => plugin.status === 'passed' && plugin.views.some((view) => view.given))
    .map((plugin) => plugin.id);
  const lines = [
    '# Smoke-Test: Community-Plugins in Mycel',
    '',
    `Stand ${meta.date}. Mycel entspricht API ${meta.apiVersion}. ${summary.plugins.length} Plugins aus \`${meta.source}\`, ` +
      `je Plugin ein eigener Start der App mit Test-Vault${meta.offline ? ', ohne Internet' : ''}. ` +
      'Erzeugt von `npm run smoke` ' +
      '(Bauplan 10, Schritt 2); nicht von Hand bearbeiten.',
    '',
    'Geprüft wird: `onload()` ohne Ausnahme, Notiz in Editor und Leseansicht, jede angemeldete View ' +
      'öffnet, Entladen, keine Konsolenfehler, die nicht schon ohne Plugin auftreten.',
    '',
    '## Quote',
    '',
    `**${percent(summary.passRate)} bestanden** (${summary.counts.passed} von ${summary.tested}), ` +
      `${percent(summary.loadRate)} geladen (${summary.loaded} von ${summary.tested}).`,
    '',
    ...(assisted.length > 0
      ? [
          `Darunter ${assisted.length} mit vorgegebenen Daten für einzelne Views: ` +
            `${pluginList(assisted, 20)}.`,
          '',
        ]
      : []),
    '| Status | Plugins |',
    '| --- | ---: |',
    ...Object.entries(STATUS_LABELS).map(
      ([status, label]) => `| ${label} | ${summary.counts[/** @type {SmokeStatus} */ (status)]} |`,
    ),
    '',
    ...causesSection(summary),
    ...givenSection(summary),
    ...commandsSection(summary),
    ...countTable(
      'Fehlende Symbole',
      'Namen am Modul `obsidian`, die Plugins abgefragt oder als Import aufgerufen haben, und ' +
        'Teile der API, die Mycel ausdrücklich noch nicht unterstützt.',
      summary.missingSymbols,
      'Symbol',
    ),
    ...countTable(
      'Fehlende Module',
      'Module, die Plugins über `require` verlangen und die Mycel nicht bereitstellt.',
      summary.missingModules,
      'Modul',
    ),
    ...countTable(
      'Fehlende globale Namen',
      '`ReferenceError: x is not defined`: Namen, die Plugins global erwarten (Bauplan 6.3).',
      summary.missingGlobals,
      'Name',
    ),
    ...countTable(
      'Eigenschaften in Fehlermeldungen',
      "`reading 'x'` und `x is not a function`: Kandidaten für fehlende Interna (Bauplan 6.2, " +
        'Stufe 3). Unscharf, weil auch Fehler der Plugins selbst hier landen.',
      summary.failingProperties,
      'Eigenschaft',
    ),
    ...countTable(
      'Häufigste Fehlermeldungen',
      'Erste Zeile je Meldung, Plugin-ID als `<plugin>`.',
      summary.messages.slice(0, 40),
      'Meldung',
      (name) => cell(name),
    ),
    ...(summary.probed
      ? countTable(
          'Vermisste Teile der API',
          'Aus dem Tiefentest (`--deep`): Eigenschaften, die Plugins an Objekten von Mycel gesucht ' +
            'und nicht gefunden haben, auch ohne Fehlermeldung. Unscharf, weil Plugins dort auch ' +
            'eigene Felder ablegen oder prüfen, welche Version von Obsidian läuft.',
          summary.probed,
          'Eigenschaft',
        )
      : []),
    '## Grundlinie ohne Plugin',
    '',
    'Diese Meldungen treten auch ohne Plugin auf und zählen bei keinem Plugin.',
    '',
    ...(summary.baseline.length > 0
      ? summary.baseline.map((message) => `- ${cell(message)}`)
      : ['Keine.']),
    '',
    '## Plugins',
    '',
    '| # | Plugin | Status | Ursache | Befehle | Views | Dauer | Erster Fehler |',
    '| ---: | --- | --- | --- | ---: | --- | ---: | --- |',
  ];
  summary.plugins.forEach((plugin, index) => {
    const views =
      plugin.views.length === 0
        ? '–'
        : `${plugin.views.filter((view) => view.ok).length}/${plugin.views.length}`;
    const firstError =
      plugin.skipped ?? plugin.messages[0] ?? (plugin.status === 'passed' ? '' : '?');
    lines.push(
      `| ${index + 1} | ${cell(plugin.name)} (\`${plugin.id}\`) | ${STATUS_LABELS[plugin.status]} | ` +
        `${plugin.causes.main ? CAUSES[plugin.causes.main].label : '–'} | ` +
        `${plugin.commands.length} | ${views} | ${(plugin.durationMs / 1000).toFixed(1)} s | ${cell(firstError)}` +
        `${plugin.droppedErrors ? ` (+${plugin.droppedErrors} weitere Meldungen)` : ''} |`,
    );
  });
  lines.push('');
  return lines.join('\n');
}

/** So viele Zeilen eines Stacktraces bleiben in `report.json`, nach der Meldung selbst. */
const MAX_STACK_LINES = 6;

/**
 * Meldung mit gekürztem Stacktrace; die ersten Aufrufe zeigen, wo es im Plugin knallt.
 * @param {string} message
 */
export function trimStack(message) {
  const lines = message.split('\n');
  const firstFrame = lines.findIndex((line) => /^\s+at /.test(line));
  if (firstFrame < 0) return message;
  const kept = lines.slice(0, firstFrame + MAX_STACK_LINES);
  const dropped = lines.length - kept.length;
  return dropped > 0 ? [...kept, `    … ${dropped} weitere Zeilen`].join('\n') : kept.join('\n');
}

/**
 * Ein Plugin in `report.json`: erst Kennung und Ergebnis, dann die Befunde, zuletzt die
 * Rohdaten des Laufs (`errors` mit gekürzten Stacktraces), aus denen `--report-only` den Bericht
 * neu berechnet. Abgeleitetes, das sich daraus ergibt, steht nicht doppelt drin.
 * @param {ReturnType<typeof summarize>['plugins'][number]} plugin
 */
function jsonPlugin(plugin) {
  return {
    id: plugin.id,
    name: plugin.name,
    ...(plugin.version === undefined ? {} : { version: plugin.version }),
    ...(plugin.downloads === undefined ? {} : { downloads: plugin.downloads }),
    status: plugin.status,
    ...(plugin.causes.main ? { causes: plugin.causes } : {}),
    ...(plugin.skipped === undefined ? {} : { skipped: plugin.skipped }),
    ...(plugin.timedOut ? { timedOut: true } : {}),
    durationMs: plugin.durationMs,
    loaded: plugin.loaded,
    loadError: plugin.loadError,
    commands: plugin.commands,
    views: plugin.views,
    messages: plugin.messages,
    gaps: plugin.gaps,
    missingSymbols: plugin.missingSymbols,
    errors: plugin.errors.map((error) => ({
      phase: error.phase,
      message: trimStack(error.message),
      ...(error.command === undefined ? {} : { command: error.command }),
    })),
    ...(plugin.droppedErrors ? { droppedErrors: plugin.droppedErrors } : {}),
    ...(plugin.deep ? { deep: plugin.deep } : {}),
  };
}

/**
 * @param {ReturnType<typeof summarize>} summary
 * @param {ReportMeta} meta
 */
export function renderJson(summary, meta) {
  const { plugins, ...overview } = summary;
  return `${JSON.stringify({ ...meta, ...overview, plugins: plugins.map(jsonPlugin) }, null, 2)}\n`;
}

/**
 * Liest die Rohdaten eines früheren Laufs aus `report.json`, damit sich der Bericht neu berechnen
 * lässt, ohne die Plugins noch einmal zu starten.
 * @param {string} json
 * @returns {{ meta: { date: string, apiVersion: string, source: string }, results: import('./smoke.mjs').SmokeResult[], baseline: string[] }}
 */
export function parseReportJson(json) {
  const report = JSON.parse(json);
  if (!Array.isArray(report?.plugins)) throw new Error('report.json enthält keine Plugins.');
  /** @type {import('./smoke.mjs').SmokeResult[]} */
  const results = report.plugins.map((/** @type {Record<string, any>} */ plugin) => ({
    id: plugin.id,
    name: plugin.name,
    ...(plugin.version === undefined ? {} : { version: plugin.version }),
    ...(plugin.downloads === undefined ? {} : { downloads: plugin.downloads }),
    ...(plugin.skipped === undefined ? {} : { skipped: plugin.skipped }),
    ...(plugin.timedOut ? { timedOut: true } : {}),
    loaded: plugin.loaded === true,
    loadError: plugin.loadError ?? null,
    commands: plugin.commands ?? [],
    views: plugin.views ?? [],
    errors: plugin.errors ?? [],
    missingSymbols: plugin.missingSymbols ?? [],
    ...(plugin.droppedErrors ? { droppedErrors: plugin.droppedErrors } : {}),
    ...(plugin.deep ? { deep: plugin.deep } : {}),
    durationMs: plugin.durationMs ?? 0,
  }));
  return {
    meta: {
      date: report.date,
      apiVersion: report.apiVersion,
      source: report.source,
      ...(report.offline ? { offline: true } : {}),
    },
    results,
    baseline: report.baseline ?? [],
  };
}
