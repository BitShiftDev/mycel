import { extractMetadata, resolveSubpath, type TextChange } from '@mycel/api-v2';

/** Der Teil einer Notiz, den eine Karte zeigt: `heading` und `text` stehen darin hintereinander. */
export interface Excerpt {
  /** Zeile der Überschrift samt Umbruch; leer, wenn die Karte keinen Abschnitt zeigt. */
  readonly heading: string;
  readonly text: string;
}

/** Eine Notiz, zerlegt für den Editor einer Karte; zusammengesetzt ergibt sie wieder die Datei. */
export interface EditableNote {
  readonly before: string;
  /** Was der Editor zeigt. */
  readonly text: string;
  readonly after: string;
}

export const EMPTY_EXCERPT: Excerpt = { heading: '', text: '' };

/** Wo der Ausschnitt in `data` steht; `null`, wenn es Abschnitt oder Block nicht gibt. */
function rangeOf(data: string, subpath: string): { from: number; text: number; to: number } | null {
  const metadata = extractMetadata(data);
  const target = resolveSubpath(metadata, subpath);
  if (!target) return null;
  const from = target.start.offset;
  const to = target.end?.offset ?? data.length;
  if (target.type !== 'heading') return { from, text: from, to };
  const heading = /^.*(?:\r?\n|$)/.exec(data.slice(from, to))?.[0] ?? '';
  return { from, text: from + heading.length, to };
}

export function excerptOf(data: string, subpath: string): Excerpt {
  if (subpath === '') return { heading: '', text: data };
  const range = rangeOf(data, subpath);
  if (!range) return EMPTY_EXCERPT;
  return { heading: data.slice(range.from, range.text), text: data.slice(range.text, range.to) };
}

/**
 * Der Teil einer Notiz, den eine Karte zum Bearbeiten anbietet; `null`, wenn es ihn nicht gibt.
 *
 * Die Überschrift eines Abschnitts bleibt draußen: An ihr hängt, was die Karte zeigt, und mit
 * einem anderen Namen wäre die Karte leer. Ebenso die Eigenschaften, die auf der Karte nicht zu
 * sehen sind, und die Leerzeilen vor dem nächsten Abschnitt, ohne die dessen Überschrift keine
 * mehr wäre.
 */
export function editableNote(data: string, subpath: string): EditableNote | null {
  if (subpath === '') {
    const from = /^\r?\n?/.exec(data.slice(frontmatterEnd(data)))?.[0].length ?? 0;
    return split(data, frontmatterEnd(data) + from, data.length);
  }
  const range = rangeOf(data, subpath);
  if (!range) return null;
  const text = data.slice(range.text, range.to);
  const gap = range.to < data.length ? (/\s*$/.exec(text)?.[0].length ?? 0) : 0;
  return split(data, range.text, range.to - gap);
}

/** Eine zusammengesetzte Notiz und wo darin der Text des Editors steht. */
export interface JoinedNote {
  readonly data: string;
  readonly from: number;
  readonly to: number;
}

/** Setzt eine zerlegte Notiz mit neuem Text zusammen; er bleibt dabei auf eigenen Zeilen. */
export function joinNote({ before, text, after }: EditableNote): JoinedNote {
  const head = text && before && !before.endsWith('\n') ? `${before}\n` : before;
  const tail = text && after && !/\n$/.test(text) && !after.startsWith('\n') ? `\n${after}` : after;
  return { data: head + text + tail, from: head.length, to: head.length + text.length };
}

/**
 * Zerlegt die Notiz neu, nachdem andere darin geschrieben haben: `changes` führen von `joined` zu
 * `data`. Neue Zeilen genau an der Grenze gehören nicht zum Text; am Rand der Datei gibt es keine Grenze.
 */
export function followNote(
  joined: JoinedNote,
  changes: readonly TextChange[],
  data: string,
): EditableNote {
  const from = joined.from === 0 ? 0 : movedStart(changes, joined.from);
  const to = joined.to === joined.data.length ? data.length : movedEnd(changes, joined.to);
  return split(data, from, Math.max(from, to));
}

function growth({ from, to, insert }: TextChange): number {
  return insert.length - (to - from);
}

function movedStart(changes: readonly TextChange[], position: number): number {
  let moved = position;
  for (const change of changes) {
    if (change.from === position && !change.insert.endsWith('\n')) break;
    if (change.to <= position) moved += growth(change);
    else if (change.from < position) return moved - (position - change.from);
    else break;
  }
  return moved;
}

function movedEnd(changes: readonly TextChange[], position: number): number {
  let moved = position;
  for (const change of changes) {
    if (change.from > position) break;
    if (change.from === position && change.insert.startsWith('\n')) break;
    if (change.to > position) return moved - (position - change.from) + change.insert.length;
    moved += growth(change);
  }
  return moved;
}

function split(data: string, from: number, to: number): EditableNote {
  return { before: data.slice(0, from), text: data.slice(from, to), after: data.slice(to) };
}

function frontmatterEnd(data: string): number {
  return extractMetadata(data).frontmatterPosition?.end.offset ?? 0;
}
