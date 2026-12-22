import { diffLines, normalizeLineEndings, type LineHunk } from './line-diff';

/** Ergebnis eines Abgleichs, siehe {@link mergeText} und `Vault.reconcile`. */
export interface MergeResult {
  readonly text: string;
  /**
   * Beide Seiten haben dieselbe Stelle verschieden geändert. Im Text steht dort die eigene
   * Fassung; die andere muss jemand aufheben.
   */
  readonly conflict: boolean;
}

function overlaps(a: LineHunk, b: LineHunk): boolean {
  if (a.from === a.to && b.from === b.to) return a.from === b.from;
  return a.from < b.to && b.from < a.to;
}

function isSame(a: LineHunk, b: LineHunk): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, index) => line === b.lines[index])
  );
}

/**
 * Drei-Wege-Abgleich nach Zeilen: führt zusammen, was seit `base` in `mine` und in `theirs`
 * geändert wurde. Änderungen an verschiedenen Zeilen gelten beide, auch an benachbarten. Haben
 * beide dieselben Zeilen verschieden geändert oder an derselben Stelle Verschiedenes eingefügt,
 * bleibt dort `mine`, und {@link MergeResult.conflict} ist gesetzt.
 *
 * Das Ergebnis hat Zeilenenden mit `\n`, wie der Editor.
 */
export function mergeText(base: string, mine: string, theirs: string): MergeResult {
  const [from, own, other] = [base, mine, theirs].map(normalizeLineEndings) as [
    string,
    string,
    string,
  ];
  if (own === other || other === from) return { text: own, conflict: false };
  if (own === from) return { text: other, conflict: false };

  const lines = from.split('\n');
  const ownHunks = diffLines(lines, own.split('\n'));
  let conflict = false;
  const accepted = diffLines(lines, other.split('\n')).filter((hunk) => {
    const touching = ownHunks.filter((candidate) => overlaps(candidate, hunk));
    if (touching.length === 0) return true;
    if (touching.length > 1 || !isSame(touching[0]!, hunk)) conflict = true;
    return false;
  });

  const hunks = [...ownHunks, ...accepted].sort((a, b) => a.from - b.from || a.to - b.to);
  const merged: string[] = [];
  let position = 0;
  for (const hunk of hunks) {
    for (; position < hunk.from; position++) merged.push(lines[position]!);
    for (const line of hunk.lines) merged.push(line);
    position = hunk.to;
  }
  for (; position < lines.length; position++) merged.push(lines[position]!);
  return { text: merged.join('\n'), conflict };
}

/**
 * Für Formate, in denen ein Abgleich nach Zeilen die Datei zerstören könnte: `mine` bleibt ganz,
 * und jede andere Änderung an der Datei ist ein Konflikt.
 */
export function keepMine(base: string, mine: string, theirs: string): MergeResult {
  const other = normalizeLineEndings(theirs);
  const conflict = other !== normalizeLineEndings(base) && other !== normalizeLineEndings(mine);
  return { text: mine, conflict };
}
