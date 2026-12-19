// Auswertung des Lasttests (Bauplan 10, Schritt 5): macht aus den Rohdaten von `measure.mjs` eine
// Tabelle mit Urteil gegen die Budgets. Reine Funktionen, ohne Electron testbar.

/**
 * Budgets aus Bauplan 10, Schritt 5 („Vault mit 10.000 Notizen in unter 3 Sekunden nutzbar;
 * Tipp-Latenz im Editor unter 16 ms; Suche unter 100 ms“). Für Graph und Bases nennt der Bauplan
 * keine Zahl; sie stehen als Messwerte im Bericht, ein Budget kommt erst, wenn eines beschlossen
 * ist (hier eintragen und in `buildRows` an die Zeile hängen).
 */
export const BUDGETS = {
  /** Vault nutzbar: Dateibaum steht und ist gezeichnet. */
  usableMs: 3_000,
  /** Arbeit je Tastendruck im Editor. */
  typingMs: 16,
  /** Suche vom Absenden bis zur Antwort des Index-Workers bzw. bis zur gezeichneten Liste. */
  searchMs: 100,
};

/** Notizenzahl, auf die sich die Budgets beziehen. */
export const BUDGET_NOTES = 10_000;

/**
 * @typedef {'ok' | 'over' | 'info' | 'missing' | 'wrong'} RowStatus
 * @typedef {{
 *   id: string,
 *   label: string,
 *   value: number | null,
 *   unit: 'ms' | 'MB' | '',
 *   budget: number | null,
 *   status: RowStatus,
 *   note?: string,
 * }} Row
 */

/**
 * Kennzahlen einer Messreihe; Perzentile nach dem Nächste-Rang-Verfahren.
 * @param {readonly number[]} values
 */
export function describeSamples(values) {
  if (values.length === 0) return { n: 0, min: 0, median: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (/** @type {number} */ q) =>
    /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]);
  return {
    n: sorted.length,
    min: /** @type {number} */ (sorted[0]),
    median: at(0.5),
    p95: at(0.95),
    max: /** @type {number} */ (sorted[sorted.length - 1]),
  };
}

/**
 * @param {unknown} section
 * @returns {section is Record<string, any>}
 */
const usable = (section) =>
  typeof section === 'object' && section !== null && !('error' in section);

/**
 * @param {string} id @param {string} label @param {number | null | undefined} value
 * @param {'ms' | 'MB' | ''} unit @param {number | null} budget @param {string} [note]
 * @returns {Row}
 */
function row(id, label, value, unit, budget, note) {
  const measured = typeof value === 'number' && Number.isFinite(value) ? value : null;
  /** @type {RowStatus} */
  let status = 'info';
  if (budget !== null) {
    status = measured === null ? 'missing' : measured <= budget ? 'ok' : 'over';
  }
  return { id, label, value: measured, unit, budget, status, ...(note ? { note } : {}) };
}

/** Beschreibung eines Abschnitts, der nicht gemessen werden konnte. */
const failure = (/** @type {unknown} */ section) =>
  typeof section === 'object' && section !== null && 'error' in section
    ? String(/** @type {{ error: unknown }} */ (section).error)
    : undefined;

/**
 * Zeilen des Berichts aus den Rohdaten.
 * @param {Record<string, any>} result Ergebnis von `measureVault`
 * @returns {Row[]}
 */
export function buildRows(result) {
  /** @type {Row[]} */
  const rows = [];
  const { start, typing, typingDuringIndex, search, bases, graph } = result;

  rows.push(
    row(
      'start.usable',
      'Vault nutzbar (Dateibaum gezeichnet)',
      start?.treeMs,
      'ms',
      BUDGETS.usableMs,
      failure(start),
    ),
    row(
      'start.index',
      'Index fertig (läuft im Hintergrund)',
      start?.indexMs,
      'ms',
      null,
      failure(start),
    ),
  );
  rows.push(
    row(
      'start.note',
      'Notiz öffnen (Klick bis Text sichtbar)',
      result.noteOpen?.ms,
      'ms',
      null,
      failure(result.noteOpen),
    ),
  );

  for (const [id, label, section] of /** @type {const} */ ([
    ['typing', 'Tippen', typing],
    ['typing-index', 'Tippen während des Index-Aufbaus', typingDuringIndex],
  ])) {
    if (!usable(section)) {
      rows.push(
        row(
          `${id}.work`,
          `${label}: Arbeit je Taste, 95. Perzentil`,
          null,
          'ms',
          BUDGETS.typingMs,
          failure(section),
        ),
      );
      continue;
    }
    const indexNote =
      id === 'typing-index' && !section['indexRunning']
        ? 'Der Index war schon fertig; entspricht dem Ruhezustand.'
        : undefined;
    rows.push(
      row(
        `${id}.work`,
        `${label}: Arbeit je Taste, 95. Perzentil`,
        section['work'].p95,
        'ms',
        BUDGETS.typingMs,
        indexNote,
      ),
      row(`${id}.max`, `${label}: Arbeit je Taste, Maximum`, section['work'].max, 'ms', null),
      row(`${id}.frame`, `${label}: Taste bis Bild, Median`, section['frame'].median, 'ms', null),
      row(
        `${id}.long`,
        `${label}: Aufgaben über 50 ms`,
        section['longTasks'].count,
        '',
        null,
        `längste ${Math.round(section['longTasks'].maxMs)} ms`,
      ),
    );
  }

  if (usable(search)) {
    for (const [id, probe] of Object.entries(search)) {
      const name = `Suche „${probe['label']}“ (${probe['query']})`;
      if (probe['wrong']) {
        rows.push({
          id: `search.${id}`,
          label: name,
          value: null,
          unit: '',
          budget: null,
          status: 'wrong',
          note: probe['wrong'],
        });
        continue;
      }
      const worker = describeSamples(probe['workerMs']);
      const total = describeSamples(probe['totalMs']);
      const files = `${probe['expectedFiles']} Dateien`;
      rows.push(
        row(
          `search.${id}.worker`,
          `${name}: Index-Worker, Median`,
          worker.n ? worker.median : null,
          'ms',
          BUDGETS.searchMs,
          files,
        ),
        row(
          `search.${id}.total`,
          `${name}: bis zur Anzeige, Median`,
          total.n ? total.median : null,
          'ms',
          BUDGETS.searchMs,
          `${files}, ${probe['drawnFiles']} davon gezeichnet`,
        ),
      );
    }
  } else {
    rows.push(row('search', 'Suche', null, 'ms', BUDGETS.searchMs, failure(search)));
  }

  if (usable(bases)) {
    rows.push(
      row(
        'bases.all',
        `Base über alle Notizen öffnen (${bases['rows']} Zeilen)`,
        bases['allMs'],
        'ms',
        null,
        bases['warnings'].join('; ') || undefined,
      ),
      row('bases.sort', 'Base nach Eigenschaft sortieren', bases['sortMs'], 'ms', null),
      row(
        'bases.grouped',
        `Base mit Filter und Gruppen öffnen (${bases['groupedRows']} Zeilen)`,
        bases['groupedMs'],
        'ms',
        null,
      ),
    );
  } else {
    rows.push(row('bases', 'Bases', null, 'ms', null, failure(bases)));
  }

  if (usable(graph)) {
    rows.push(
      row('graph.data', 'Graph: Daten aufgebaut', graph['dataMs'], 'ms', null, graph['status']),
      row(
        'graph.frame',
        'Graph: erstes Bild',
        graph['firstFrameMs'],
        'ms',
        null,
        `${graph['drawnNodes']} Knoten gezeichnet`,
      ),
      row(
        'graph.layout',
        'Graph: Layout fertig',
        graph['layoutMs'],
        'ms',
        null,
        graph['layoutMs'] === null ? 'nicht beobachtet' : undefined,
      ),
      row(
        'graph.fps',
        'Graph: Bildabstand beim Anordnen, 95. Perzentil',
        graph['frames'].p95Ms,
        'ms',
        null,
        `${graph['frames'].frames} Bilder in 2 s, längster ${Math.round(graph['frames'].maxMs)} ms`,
      ),
    );
  } else {
    rows.push(row('graph', 'Graph', null, 'ms', null, failure(graph)));
  }

  for (const [id, label, section] of /** @type {const} */ ([
    ['idle', 'nach Index und Tippen', result['memoryIdle']],
    ['search', 'nach der Suche', result['memoryAfterSearch']],
    ['bases', 'nach Bases', result['memoryAfterBases']],
    ['end', 'am Ende des Laufs (nach dem Graphen)', result['memoryEnd']],
  ])) {
    if (usable(section)) {
      rows.push(
        row(`memory.${id}`, `Speicher aller Prozesse ${label}`, section['totalMb'], 'MB', null),
        row(
          `memory.${id}.renderer`,
          `Speicher des Renderers ${label}`,
          section['rendererMb'],
          'MB',
          null,
          `JS-Heap ${Math.round(section['rendererHeapMb'])} MB`,
        ),
      );
    } else {
      rows.push(row(`memory.${id}`, `Speicher ${label}`, null, 'MB', null, failure(section)));
    }
  }
  return rows;
}

/**
 * Zählt die Urteile. `passed` ist wahr, wenn kein Budget gerissen, keine Messung ausgefallen
 * und kein Suchergebnis falsch ist.
 * @param {readonly Row[]} rows
 */
export function summarize(rows) {
  const count = (/** @type {RowStatus} */ status) => rows.filter((r) => r.status === status).length;
  const budgeted = rows.filter((r) => r.budget !== null);
  return {
    budgeted: budgeted.length,
    ok: count('ok'),
    over: count('over'),
    missing: count('missing'),
    wrong: count('wrong'),
    passed: count('over') + count('missing') + count('wrong') === 0,
  };
}

/** @param {number} value @param {'ms' | 'MB' | ''} unit */
export function formatValue(value, unit) {
  if (unit === 'ms' && value >= 10_000)
    return `${(value / 1000).toLocaleString('de', { maximumFractionDigits: 1 })} s`;
  const digits = value >= 100 || Number.isInteger(value) ? 0 : value >= 10 ? 1 : 2;
  const text = value.toLocaleString('de', { maximumFractionDigits: digits });
  return unit ? `${text} ${unit}` : text;
}

const STATUS_TEXT = /** @type {const} */ ({
  ok: 'eingehalten',
  over: '**gerissen**',
  info: '',
  missing: '**nicht gemessen**',
  wrong: '**falsches Ergebnis**',
});

/** @param {string} text */
const cell = (text) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ');

/**
 * Bericht als Markdown.
 * @param {Record<string, any>} result
 * @param {{ date: string, notes: number, seed: number, vault: Record<string, any> }} meta
 */
export function renderMarkdown(result, meta) {
  const rows = buildRows(result);
  const summary = summarize(rows);
  const { vault } = meta;
  const env = result['environment'] ?? {};
  const lines = [
    '# Lasttest',
    '',
    `Stand ${meta.date}, ${meta.notes.toLocaleString('de')} Notizen, Startwert ${meta.seed}. ` +
      `Budgets aus Bauplan 10, Schritt 5; sie gelten für ${BUDGET_NOTES.toLocaleString('de')} Notizen.`,
    '',
    meta.notes < BUDGET_NOTES
      ? `**Dieser Lauf hat weniger als ${BUDGET_NOTES.toLocaleString('de')} Notizen; die Urteile sind nur ein Anhalt.**\n`
      : '',
    summary.passed
      ? `**Alle ${summary.budgeted} Budgets eingehalten.**`
      : `**${summary.over} Budgets gerissen, ${summary.missing} nicht gemessen, ${summary.wrong} falsche Suchergebnisse** (von ${summary.budgeted} Budgets).`,
    '',
    '## Messwerte',
    '',
    '| Messung | Wert | Budget | Urteil | Anmerkung |',
    '| --- | ---: | ---: | --- | --- |',
    ...rows.map((r) =>
      [
        cell(r.label),
        r.value === null ? '–' : formatValue(r.value, r.unit),
        r.budget === null ? '' : `< ${formatValue(r.budget, r.unit)}`,
        STATUS_TEXT[r.status],
        cell(r.note ?? ''),
      ]
        .join(' | ')
        .replace(/^/, '| ')
        .replace(/$/, ' |'),
    ),
    '',
    '## Vault',
    '',
    `- ${vault['notes'].toLocaleString('de')} Notizen, ${vault['files'].toLocaleString('de')} Dateien in ${vault['folders'].toLocaleString('de')} Ordnern, ${(vault['bytes'] / 1024 / 1024).toLocaleString('de', { maximumFractionDigits: 1 })} MB Text`,
    `- ${vault['links'].toLocaleString('de')} Links, davon ${vault['unresolvedLinks'].toLocaleString('de')} ohne Ziel`,
    `- größte Notiz ${Math.round(vault['largestNote'].bytes / 1024)} kB`,
    '',
    '## Umgebung',
    '',
    `- ${env['platform'] ?? '?'} (${env['arch'] ?? '?'}), ${env['cpu'] ?? '?'} mit ${env['cpuCount'] ?? '?'} Kernen, ${env['memoryGb'] ?? '?'} GB Speicher`,
    `- Electron ${env['electron'] ?? '?'}, Chromium ${env['chromium'] ?? '?'}, WebGL: ${env['webgl'] || 'unbekannt'}`,
    `- App-Start bis Startseite: ${result['appStartMs'] ?? '?'} ms (nicht Teil der Budgets)`,
    '',
    '## So wird gemessen',
    '',
    '- **Nutzbar:** vom Klick auf „Vault öffnen …“ bis zum ersten Bild mit Dateibaum. Der Index läuft danach im Hintergrund und steht getrennt.',
    '- **Arbeit je Taste:** Zeit vom Tastendruck bis der Hauptthread wieder frei ist, plus die Zeit des Bildes (Stil, Layout, Zeichnen). Das Warten auf den nächsten Bildschirmtakt zählt nicht, es ist keine Arbeit der App. „Taste bis Bild“ enthält es.',
    '- **Suche:** Eingabe und Eingabetaste bis zur gezeichneten Trefferliste; „Index-Worker“ ist die Zeit von der Anfrage bis zur Antwort. Die erwartete Zahl der Dateien zählt der Generator selbst im Text; stimmt sie nicht, gilt das Ergebnis als falsch.',
    '- Alle Zeiten kommen aus dem Renderer (`performance.now()`); mehrere Läufe je Suche, ausgewiesen ist der Median.',
    '',
  ];
  const errors = /** @type {string[]} */ (result['consoleErrors'] ?? []);
  if (errors.length > 0) {
    lines.push('## Konsolenfehler', '', ...errors.map((e) => `- ${cell(e).slice(0, 200)}`), '');
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Rohdaten samt Zeilen als JSON, für Vergleiche zwischen Läufen.
 * @param {Record<string, any>} result
 * @param {Record<string, any>} meta
 */
export function renderJson(result, meta) {
  const rows = buildRows(result);
  return `${JSON.stringify({ meta, summary: summarize(rows), rows, result }, null, 2)}\n`;
}
