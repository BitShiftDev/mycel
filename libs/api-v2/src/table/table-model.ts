/**
 * Tabellenmodell für den Tabellen-Editor der Live Preview (Bauplan 5, P4): GFM-Tabellen als
 * Zellen und Ausrichtungen, dazu die Änderungen als reine Funktionen. Das Modell hält den rohen
 * Markdown-Text jeder Zelle (`\|` bleibt stehen), so geht beim Hin und Zurück nichts verloren.
 */

/** Ausrichtung einer Spalte; `null` ist die Voreinstellung. */
export type TableAlign = 'left' | 'center' | 'right' | null;

export interface TableModel {
  /** Zeilen mit Zellen; `cells[0]` ist die Kopfzeile, jede Zeile hat gleich viele Zellen. */
  readonly cells: readonly (readonly string[])[];
  /** Ausrichtung je Spalte. */
  readonly align: readonly TableAlign[];
}

const DELIMITER_CELL = /^:?-+:?$/;
const MIN_COLUMN_WIDTH = 3;

/** Teilt eine Zeile an unmaskierten `|`; führendes und schließendes `|` sind optional. */
export function splitTableRow(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === '\\' && index + 1 < text.length) {
      current += char + text[index + 1];
      index++;
    } else if (char === '|') {
      cells.push(current);
      current = '';
    } else current += char;
  }
  cells.push(current);
  if (text.startsWith('|')) cells.shift();
  if (text.endsWith('|') && !text.endsWith('\\|') && cells.length > 0) cells.pop();
  return cells.map((cell) => cell.trim());
}

function alignOf(cell: string): TableAlign {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  return left ? 'left' : null;
}

/** Liest eine Tabelle aus ihrem Quelltext; `null`, wenn die Trennzeile fehlt oder nicht passt. */
export function parseTable(source: string): TableModel | null {
  const lines = source.split('\n').filter((line) => line.trim() !== '');
  if (lines.length < 2) return null;
  const header = splitTableRow(lines[0]!);
  const delimiter = splitTableRow(lines[1]!);
  if (header.length === 0 || !delimiter.every((cell) => DELIMITER_CELL.test(cell))) return null;
  const columns = header.length;
  const fit = (row: readonly string[]): string[] =>
    Array.from({ length: columns }, (_, index) => row[index] ?? '');
  return {
    cells: [header, ...lines.slice(2).map((line) => fit(splitTableRow(line)))],
    align: Array.from({ length: columns }, (_, index) => alignOf(delimiter[index] ?? '')),
  };
}

function textWidth(text: string): number {
  return [...text].length;
}

function delimiterCell(align: TableAlign, width: number): string {
  const left = align === 'left' || align === 'center' ? ':' : '';
  const right = align === 'right' || align === 'center' ? ':' : '';
  return left + '-'.repeat(Math.max(1, width - left.length - right.length)) + right;
}

/** Schreibt das Modell als Tabelle mit gleich breiten Spalten, wie man sie von Hand setzt. */
export function serializeTable(model: TableModel): string {
  const columns = model.align.length;
  const widths = Array.from({ length: columns }, (_, column) =>
    Math.max(MIN_COLUMN_WIDTH, ...model.cells.map((row) => textWidth(row[column] ?? ''))),
  );
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, column) => cell + ' '.repeat(widths[column]! - textWidth(cell))).join(' | ')} |`;
  const delimiter = `| ${model.align.map((align, column) => delimiterCell(align, widths[column]!)).join(' | ')} |`;
  const [header, ...rows] = model.cells;
  return [line(header ?? []), delimiter, ...rows.map(line)].join('\n');
}

/** Zellentext für das Modell: Zeilenumbrüche werden Leerzeichen, `|` wird maskiert. */
export function toCellText(text: string): string {
  return text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/(\\*)\|/g, (match, slashes: string) =>
      slashes.length % 2 === 0 ? `${slashes}\\|` : match,
    )
    .trim();
}

function emptyRow(columns: number): string[] {
  return Array.from({ length: columns }, () => '');
}

/** Neue leere Tabelle; die Kopfzeile bleibt leer, damit man sie gleich ausfüllen kann. */
export function emptyTable(columns: number, rows: number): TableModel {
  return {
    cells: Array.from({ length: rows + 1 }, () => emptyRow(columns)),
    align: Array.from({ length: columns }, () => null),
  };
}

export function columnCount(model: TableModel): number {
  return model.align.length;
}

/** Zeilen einschließlich Kopfzeile. */
export function rowCount(model: TableModel): number {
  return model.cells.length;
}

/** Fügt eine leere Zeile ein; `at` zählt ab 1 (die Kopfzeile bleibt oben), `rowCount` hängt an. */
export function insertRow(model: TableModel, at: number): TableModel {
  const index = Math.min(Math.max(at, 1), model.cells.length);
  const cells = [...model.cells];
  cells.splice(index, 0, emptyRow(columnCount(model)));
  return { ...model, cells };
}

/** Fügt eine leere Spalte vor `at` ein; `columnCount` hängt an. */
export function insertColumn(model: TableModel, at: number): TableModel {
  const index = Math.min(Math.max(at, 0), columnCount(model));
  const insert = <T>(row: readonly T[], value: T): T[] => {
    const next = [...row];
    next.splice(index, 0, value);
    return next;
  };
  return {
    cells: model.cells.map((row) => insert(row, '')),
    align: insert(model.align, null),
  };
}

/** Entfernt Zeilen (ab 1); die Kopfzeile bleibt immer. */
export function deleteRows(model: TableModel, rows: Iterable<number>): TableModel {
  const drop = new Set(rows);
  return { ...model, cells: model.cells.filter((_, index) => index === 0 || !drop.has(index)) };
}

/** Entfernt Spalten; `null`, wenn keine übrig bliebe. */
export function deleteColumns(model: TableModel, columns: Iterable<number>): TableModel | null {
  const drop = new Set(columns);
  const keep = model.align.map((_, index) => index).filter((index) => !drop.has(index));
  if (keep.length === 0) return null;
  return {
    cells: model.cells.map((row) => keep.map((index) => row[index] ?? '')),
    align: keep.map((index) => model.align[index] ?? null),
  };
}

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Verschiebt eine Zeile (ab 1) an eine andere Stelle (ab 1). */
export function moveRow(model: TableModel, from: number, to: number): TableModel {
  if (from < 1 || to < 1 || from >= model.cells.length || to >= model.cells.length) return model;
  return { ...model, cells: move(model.cells, from, to) };
}

/** Verschiebt eine Spalte samt Ausrichtung. */
export function moveColumn(model: TableModel, from: number, to: number): TableModel {
  const last = columnCount(model) - 1;
  if (from < 0 || to < 0 || from > last || to > last) return model;
  return {
    cells: model.cells.map((row) => move(row, from, to)),
    align: move(model.align, from, to),
  };
}

export function setAlign(
  model: TableModel,
  columns: Iterable<number>,
  align: TableAlign,
): TableModel {
  const set = new Set(columns);
  return { ...model, align: model.align.map((old, index) => (set.has(index) ? align : old)) };
}

export function setCell(model: TableModel, row: number, column: number, text: string): TableModel {
  if (model.cells[row]?.[column] === undefined) return model;
  return {
    ...model,
    cells: model.cells.map((cells, index) =>
      index === row ? cells.map((cell, at) => (at === column ? text : cell)) : cells,
    ),
  };
}
