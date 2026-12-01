import type { LinkReference } from '@mycel/api-v2';

/** Ein Verweis im Text einer Quelle, mit etwas Umgebung aus derselben Zeile. */
export interface BacklinkMatch {
  /** Offsets im Text der Quelle, Ende exklusiv. */
  readonly from: number;
  readonly to: number;
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

/** Verweise einer Quelle, aufbereitet für die Liste: Textstellen und Frontmatter-Schlüssel. */
export interface BacklinkContext {
  readonly matches: readonly BacklinkMatch[];
  /** Eigenschaften, über die die Quelle verweist, ohne Listenindex, etwa `verwandt`. */
  readonly properties: readonly string[];
}

/** So viele Zeichen Umgebung stehen höchstens vor und nach einem Verweis. */
const CONTEXT_CHARS = 60;

/**
 * Bereitet die Verweise einer Quelle auf (Bauplan 5, P2: Backlinks). Steht ein Verweis nicht mehr
 * an seiner Stelle, weil der Text neuer ist als der Index, gilt das nächste Vorkommen desselben
 * Verweises; fehlt er ganz, entfällt er.
 */
export function backlinkContext(
  text: string,
  references: readonly LinkReference[],
): BacklinkContext {
  const matches: BacklinkMatch[] = [];
  const properties: string[] = [];
  for (const reference of references) {
    if (!('position' in reference)) {
      const key = reference.key.replace(/\.\d+$/, '');
      if (!properties.includes(key)) properties.push(key);
      continue;
    }
    const from = locate(text, reference.original, reference.position.start.offset);
    if (from === null) continue;
    const to = from + reference.original.length;
    const lineStart = text.lastIndexOf('\n', from - 1) + 1;
    const lineEnd = text.indexOf('\n', to);
    matches.push({
      from,
      to,
      before: shortenStart(text.slice(lineStart, from).trimStart()),
      match: text.slice(from, to),
      after: shortenEnd(text.slice(to, lineEnd === -1 ? text.length : lineEnd).trimEnd()),
    });
  }
  return { matches, properties };
}

/** Stelle eines Verweises: an der erwarteten Stelle oder am nächstgelegenen Vorkommen. */
function locate(text: string, original: string, offset: number): number | null {
  if (text.startsWith(original, offset)) return offset;
  const after = text.indexOf(original, offset);
  const before = text.lastIndexOf(original, offset);
  if (after === -1) return before === -1 ? null : before;
  if (before === -1) return after;
  return after - offset <= offset - before ? after : before;
}

function shortenStart(value: string): string {
  return value.length <= CONTEXT_CHARS ? value : `…${value.slice(-CONTEXT_CHARS)}`;
}

function shortenEnd(value: string): string {
  return value.length <= CONTEXT_CHARS ? value : `${value.slice(0, CONTEXT_CHARS)}…`;
}
