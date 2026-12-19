/**
 * Bauplan 10, Schritt 5: Urteil und Bericht des Lasttests. Die Messung selbst braucht Electron und
 * läuft nicht in den Unit-Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  buildRows,
  BUDGETS,
  describeSamples,
  formatValue,
  renderJson,
  renderMarkdown,
  summarize,
} from './report.mjs';

const typing = (/** @type {number} */ p95) => ({
  chars: 80,
  work: { n: 80, min: 1, median: 5, p95, max: p95 + 2 },
  handled: { n: 80, min: 1, median: 3, p95: 5, max: 9 },
  frame: { n: 80, min: 2, median: 9, p95: 20, max: 30 },
  longTasks: { count: 0, maxMs: 0 },
  indexRunning: false,
});

const probe = (/** @type {Partial<Record<string, unknown>>} */ overrides = {}) => ({
  label: 'seltener Begriff',
  query: 'Qxseltenwort',
  expectedFiles: 25,
  files: 25,
  totalMs: [20, 22, 21],
  workerMs: [8, 9, 10],
  wrong: null,
  drawnFiles: 25,
  ...overrides,
});

/** Ein Ergebnis, das alle Budgets einhält. */
function goodResult(/** @type {Record<string, unknown>} */ overrides = {}) {
  return {
    environment: { platform: 'Linux', arch: 'x64', cpu: 'Test', cpuCount: 8, memoryGb: 16 },
    appStartMs: 400,
    start: { treeMs: 900, indexMs: 18_000 },
    noteOpen: { ms: 50 },
    typing: typing(11),
    typingDuringIndex: { ...typing(14), indexRunning: true },
    search: {
      selten: probe(),
      haeufig: probe({
        label: 'Wort in fast jeder Notiz',
        query: 'und',
        expectedFiles: 9681,
        totalMs: [60],
        workerMs: [90],
      }),
    },
    bases: {
      allMs: 150,
      rows: 10_000,
      sortMs: 300,
      groupedMs: 160,
      groupedRows: 2_248,
      warnings: [],
    },
    graph: {
      dataMs: 70,
      firstFrameMs: 970,
      layoutMs: 9_500,
      status: '10.287 Knoten · 38.087 Verbindungen',
      drawnNodes: 10_287,
      frames: { frames: 241, medianMs: 8, p95Ms: 8.4, maxMs: 9 },
    },
    memoryIdle: { totalMb: 1400, rendererMb: 950, mainMb: 100, gpuMb: 200, rendererHeapMb: 415 },
    memoryAfterSearch: {
      totalMb: 2000,
      rendererMb: 1500,
      mainMb: 100,
      gpuMb: 200,
      rendererHeapMb: 600,
    },
    memoryAfterBases: {
      totalMb: 2200,
      rendererMb: 1700,
      mainMb: 100,
      gpuMb: 200,
      rendererHeapMb: 700,
    },
    memoryEnd: { totalMb: 2400, rendererMb: 1950, mainMb: 100, gpuMb: 200, rendererHeapMb: 815 },
    consoleErrors: [],
    ...overrides,
  };
}

/** @param {readonly import('./report.mjs').Row[]} rows @param {string} id */
const rowOf = (rows, id) => rows.find((r) => r.id === id);

describe('describeSamples', () => {
  it('liefert Median, 95. Perzentil und Maximum nach dem Nächste-Rang-Verfahren', () => {
    const stats = describeSamples(Array.from({ length: 100 }, (_, i) => 100 - i));
    expect(stats).toEqual({ n: 100, min: 1, median: 50, p95: 95, max: 100 });
  });

  it('kommt mit einem Wert und ohne Werte zurecht', () => {
    expect(describeSamples([7])).toEqual({ n: 1, min: 7, median: 7, p95: 7, max: 7 });
    expect(describeSamples([])).toEqual({ n: 0, min: 0, median: 0, p95: 0, max: 0 });
  });
});

describe('buildRows', () => {
  it('hält die Budgets aus Bauplan 10 ein, wenn die Werte darunter liegen', () => {
    expect(BUDGETS).toEqual({ usableMs: 3_000, typingMs: 16, searchMs: 100 });
    const rows = buildRows(goodResult());
    expect(rowOf(rows, 'start.usable')).toMatchObject({ value: 900, budget: 3_000, status: 'ok' });
    expect(rowOf(rows, 'typing.work')).toMatchObject({ value: 11, budget: 16, status: 'ok' });
    expect(rowOf(rows, 'search.selten.worker')).toMatchObject({
      value: 9,
      budget: 100,
      status: 'ok',
    });
    expect(summarize(rows)).toMatchObject({ passed: true, over: 0, missing: 0, wrong: 0 });
  });

  it('meldet gerissene Budgets', () => {
    const rows = buildRows(
      goodResult({
        start: { treeMs: 3_200, indexMs: 20_000 },
        typing: typing(17),
        search: { haeufig: probe({ workerMs: [113] }) },
      }),
    );
    expect(rowOf(rows, 'start.usable')?.status).toBe('over');
    expect(rowOf(rows, 'typing.work')?.status).toBe('over');
    expect(rowOf(rows, 'search.haeufig.worker')?.status).toBe('over');
    const summary = summarize(rows);
    expect(summary.over).toBe(3);
    expect(summary.passed).toBe(false);
  });

  it('gibt dem Zeichnen der Trefferliste dasselbe Budget wie dem Worker', () => {
    const rows = buildRows(
      goodResult({ search: { haeufig: probe({ totalMs: [150], drawnFiles: 40 }) } }),
    );
    expect(rowOf(rows, 'search.haeufig.total')).toMatchObject({
      value: 150,
      budget: 100,
      status: 'over',
      note: expect.stringContaining('40 davon gezeichnet'),
    });
    expect(rowOf(buildRows(goodResult()), 'search.haeufig.total')?.status).toBe('ok');
  });

  it('wertet einen ausgefallenen Abschnitt als nicht gemessen, nicht als bestanden', () => {
    const rows = buildRows(
      goodResult({ typing: { error: 'Der Editor fehlt.' }, search: { error: 'kaputt' } }),
    );
    expect(rowOf(rows, 'typing.work')).toMatchObject({
      value: null,
      status: 'missing',
      note: 'Der Editor fehlt.',
    });
    expect(rowOf(rows, 'search')).toMatchObject({ status: 'missing', note: 'kaputt' });
    expect(summarize(rows).passed).toBe(false);
  });

  it('wertet eine falsche Trefferzahl der Suche als Fehler, auch wenn sie schnell war', () => {
    const rows = buildRows(
      goodResult({
        search: { selten: probe({ wrong: 'erwartet 25 Dateien, die Ansicht zeigt „3“' }) },
      }),
    );
    expect(rowOf(rows, 'search.selten')).toMatchObject({ status: 'wrong' });
    expect(summarize(rows)).toMatchObject({ wrong: 1, passed: false });
  });

  it('führt Graph, Bases und Speicher ohne Budget auf, auch wenn der Graph ausfällt', () => {
    const rows = buildRows(goodResult({ graph: { error: 'Kein Bild' } }));
    expect(rowOf(rows, 'bases.all')).toMatchObject({ value: 150, status: 'info' });
    expect(rowOf(rows, 'graph')).toMatchObject({ value: null, status: 'info', note: 'Kein Bild' });
    expect(rowOf(rows, 'memory.idle')).toMatchObject({ value: 1400, unit: 'MB' });
    expect(rowOf(rows, 'memory.end.renderer')).toMatchObject({
      value: 1950,
      note: 'JS-Heap 815 MB',
    });
    expect(summarize(rows).passed).toBe(true);
  });

  it('weist darauf hin, wenn der Index beim Tippen schon fertig war', () => {
    const rows = buildRows(goodResult({ typingDuringIndex: typing(12) }));
    expect(rowOf(rows, 'typing-index.work')?.note).toMatch(/schon fertig/);
    expect(rowOf(buildRows(goodResult()), 'typing-index.work')?.note).toBeUndefined();
  });
});

describe('formatValue', () => {
  it('rundet nach Größe und schreibt lange Zeiten in Sekunden', () => {
    expect(formatValue(0.5, 'ms')).toBe('0,5 ms');
    expect(formatValue(11.74, 'ms')).toBe('11,7 ms');
    expect(formatValue(899.4, 'ms')).toBe('899 ms');
    expect(formatValue(4_756, 'ms')).toBe('4.756 ms');
    expect(formatValue(18_300, 'ms')).toBe('18,3 s');
    expect(formatValue(1422, 'MB')).toBe('1.422 MB');
    expect(formatValue(3, '')).toBe('3');
  });
});

describe('renderMarkdown und renderJson', () => {
  const meta = {
    date: '2026-12-19',
    notes: 10_000,
    seed: 1,
    vault: {
      notes: 10_000,
      files: 10_002,
      folders: 513,
      bytes: 36_403_379,
      links: 37_772,
      unresolvedLinks: 1_880,
      largestNote: { path: 'a.md', bytes: 26_000 },
    },
  };

  it('nennt Urteil, Tabelle und Messweise', () => {
    const ok = renderMarkdown(goodResult(), meta);
    expect(ok).toContain('# Lasttest');
    expect(ok).toMatch(/Alle \d+ Budgets eingehalten/);
    expect(ok).toContain(
      '| Vault nutzbar (Dateibaum gezeichnet) | 900 ms | < 3.000 ms | eingehalten |',
    );
    expect(ok).toContain('## So wird gemessen');
    expect(ok).not.toContain('weniger als');

    const bad = renderMarkdown(goodResult({ start: { treeMs: 3_500, indexMs: 1 } }), meta);
    expect(bad).toMatch(/1 Budgets gerissen/);
    expect(bad).toContain('**gerissen**');
  });

  it('warnt bei weniger Notizen als das Budget voraussetzt', () => {
    expect(renderMarkdown(goodResult(), { ...meta, notes: 500 })).toContain(
      'weniger als 10.000 Notizen',
    );
  });

  it('listet Konsolenfehler und schützt Tabellenzellen vor senkrechten Strichen', () => {
    const text = renderMarkdown(goodResult({ consoleErrors: ['Fehler | mit Strich'] }), meta);
    expect(text).toContain('## Konsolenfehler');
    expect(text).toContain('Fehler \\| mit Strich');
  });

  it('schreibt JSON mit Urteil, Zeilen und Rohdaten', () => {
    const parsed = JSON.parse(renderJson(goodResult(), meta));
    expect(parsed.meta.notes).toBe(10_000);
    expect(parsed.summary.passed).toBe(true);
    expect(parsed.rows.length).toBeGreaterThan(10);
    expect(parsed.result.start.treeMs).toBe(900);
  });
});
