/** Ein geänderter Bereich: Zeilen `from` bis `to` (ohne `to`) des alten Texts werden zu `lines`. */
export interface LineHunk {
  readonly from: number;
  readonly to: number;
  readonly lines: readonly string[];
}

/** Eine Änderung am Text in Zeichen, wie CodeMirror sie nimmt; alle beziehen sich auf den alten. */
export interface TextChange {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/**
 * So viele Unterschiede sucht der Vergleich einzeln. Darüber gilt der ganze Bereich als geändert:
 * Zeit und Speicher wachsen quadratisch, und so verschiedene Texte haben kaum etwas gemeinsam.
 */
const MAX_EDITS = 1500;

/** Zeilenenden wie im Editor: Windows-Zeilenenden sind für den Vergleich keine Änderung. */
export function normalizeLineEndings(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

/** Paare gleicher Zeilen in aufsteigender Folge; `null`, wenn es zu viele Unterschiede gibt. */
function matchLines(a: readonly string[], b: readonly string[]): [number, number][] | null {
  // Kürzeste Folge von Änderungen nach Myers („An O(ND) Difference Algorithm“).
  const limit = Math.min(a.length + b.length, MAX_EDITS);
  const offset = limit + 1;
  const furthest = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];
  for (let edits = 0; edits <= limit; edits++) {
    trace.push(furthest.slice(offset - edits - 1, offset + edits + 2));
    for (let k = -edits; k <= edits; k += 2) {
      const down =
        k === -edits ||
        (k !== edits && (furthest[offset + k - 1] ?? 0) < (furthest[offset + k + 1] ?? 0));
      let x = down ? (furthest[offset + k + 1] ?? 0) : (furthest[offset + k - 1] ?? 0) + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
      furthest[offset + k] = x;
      if (x >= a.length && x - k >= b.length) return backtrack(trace, a.length, b.length);
    }
  }
  return null;
}

function backtrack(trace: readonly Int32Array[], endA: number, endB: number): [number, number][] {
  const pairs: [number, number][] = [];
  let x = endA;
  let y = endB;
  for (let edits = trace.length - 1; edits >= 0; edits--) {
    // Der Ausschnitt beginnt bei der Diagonalen `-edits - 1`.
    const row = trace[edits]!;
    const at = (k: number) => row[k + edits + 1] ?? 0;
    const k = x - y;
    const down = k === -edits || (k !== edits && at(k - 1) < at(k + 1));
    const previousK = down ? k + 1 : k - 1;
    const previousX = edits === 0 ? 0 : at(previousK);
    const previousY = edits === 0 ? 0 : previousX - previousK;
    while (x > previousX && y > previousY) pairs.push([--x, --y]);
    x = previousX;
    y = previousY;
  }
  return pairs.reverse();
}

/** Die geänderten Bereiche von `a` nach `b`; dazwischen liegt immer mindestens eine gleiche Zeile. */
export function diffLines(a: readonly string[], b: readonly string[]): LineHunk[] {
  const max = Math.min(a.length, b.length);
  let start = 0;
  while (start < max && a[start] === b[start]) start++;
  let end = 0;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const middleA = a.slice(start, a.length - end);
  const middleB = b.slice(start, b.length - end);
  if (middleA.length === 0 && middleB.length === 0) return [];

  const hunks: LineHunk[] = [];
  let fromA = 0;
  let fromB = 0;
  const close = (toA: number, toB: number) => {
    if (toA > fromA || toB > fromB) {
      hunks.push({ from: start + fromA, to: start + toA, lines: middleB.slice(fromB, toB) });
    }
    fromA = toA + 1;
    fromB = toB + 1;
  };
  for (const [x, y] of matchLines(middleA, middleB) ?? []) close(x, y);
  close(middleA.length, middleB.length);
  return hunks;
}

/**
 * Die Änderungen von `a` nach `b`, je Bereich auf die wirklich verschiedenen Zeichen gekürzt. So
 * bleiben Cursor und Scrollposition stehen, auch wenn sich oben und unten zugleich etwas ändert.
 */
export function textChanges(a: string, b: string): TextChange[] {
  if (a === b) return [];
  const lines = a.split('\n');
  const starts = [0];
  for (const line of lines) starts.push(starts[starts.length - 1]! + line.length + 1);

  return diffLines(lines, b.split('\n')).map((hunk) => {
    // Am Textende fehlt der Umbruch hinter der letzten Zeile; dort gehört der davor dazu.
    const atEnd = hunk.to === lines.length;
    const whole = atEnd && hunk.from === 0;
    let from = whole ? 0 : starts[hunk.from]! - (atEnd ? 1 : 0);
    let to = atEnd ? a.length : starts[hunk.to]!;
    let insert = whole
      ? hunk.lines.join('\n')
      : hunk.lines.map((line) => (atEnd ? `\n${line}` : `${line}\n`)).join('');

    const max = Math.min(to - from, insert.length);
    let start = 0;
    while (start < max && a.charCodeAt(from + start) === insert.charCodeAt(start)) start++;
    let end = 0;
    while (
      end < max - start &&
      a.charCodeAt(to - 1 - end) === insert.charCodeAt(insert.length - 1 - end)
    ) {
      end++;
    }
    insert = insert.slice(start, insert.length - end);
    from += start;
    to -= end;
    return { from, to, insert };
  });
}
