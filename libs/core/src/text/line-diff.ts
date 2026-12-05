export type DiffKind = 'same' | 'added' | 'removed';

export interface DiffLine {
  readonly kind: DiffKind;
  readonly text: string;
}

/** Ausgelassene, unveränderte Zeilen. */
export interface DiffGap {
  readonly kind: 'gap';
  readonly count: number;
}

export type DiffRow = DiffLine | DiffGap;

/**
 * Obergrenze der Vergleichstabelle (Zeilen alt × neu nach Abzug von Anfang und Ende). Darüber
 * gilt der ganze Mittelteil als ersetzt, statt die Oberfläche einfrieren zu lassen.
 */
const MAX_CELLS = 4_000_000;

function lines(text: string): string[] {
  return text === '' ? [] : text.split(/\r?\n/);
}

const line =
  (kind: DiffKind) =>
  (text: string): DiffLine => ({ kind, text });

/** Längste gemeinsame Teilfolge, klassisch über eine Tabelle von hinten. */
function compare(before: readonly string[], after: readonly string[]): DiffLine[] {
  const rows = before.length;
  const columns = after.length;
  if (rows * columns > MAX_CELLS) {
    return [...before.map(line('removed')), ...after.map(line('added'))];
  }
  const width = columns + 1;
  const table = new Uint32Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      table[i * width + j] =
        before[i] === after[j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < columns) {
    if (before[i] === after[j]) {
      result.push({ kind: 'same', text: before[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      result.push({ kind: 'removed', text: before[i++]! });
    } else {
      result.push({ kind: 'added', text: after[j++]! });
    }
  }
  return result.concat(before.slice(i).map(line('removed')), after.slice(j).map(line('added')));
}

/** Zeilenweiser Unterschied von `before` zu `after`, etwa für die Dateiwiederherstellung. */
export function diffLines(before: string, after: string): DiffLine[] {
  const old = lines(before);
  const next = lines(after);
  const max = Math.min(old.length, next.length);
  let start = 0;
  while (start < max && old[start] === next[start]) start++;
  let end = 0;
  while (end < max - start && old[old.length - 1 - end] === next[next.length - 1 - end]) end++;
  return [
    ...old.slice(0, start).map(line('same')),
    ...compare(old.slice(start, old.length - end), next.slice(start, next.length - end)),
    ...old.slice(old.length - end).map(line('same')),
  ];
}

/** Behält um jede Änderung `context` Zeilen und fasst den Rest zu Lücken zusammen. */
export function collapseDiff(diff: readonly DiffLine[], context = 3): DiffRow[] {
  const keep = new Array<boolean>(diff.length).fill(false);
  diff.forEach((item, index) => {
    if (item.kind === 'same') return;
    const last = Math.min(diff.length - 1, index + context);
    for (let i = Math.max(0, index - context); i <= last; i++) keep[i] = true;
  });
  const rows: DiffRow[] = [];
  let skipped = 0;
  diff.forEach((item, index) => {
    if (!keep[index]) {
      skipped++;
      return;
    }
    if (skipped > 0) rows.push({ kind: 'gap', count: skipped });
    skipped = 0;
    rows.push(item);
  });
  if (skipped > 0) rows.push({ kind: 'gap', count: skipped });
  return rows;
}
