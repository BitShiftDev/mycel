import type { CachedMetadata } from '@mycel/api-v2';

/** Eine Fußnote mit Definition, fertig zum Anzeigen. */
export interface FootnoteEntry {
  readonly id: string;
  /** Nummer wie in der Leseansicht; `null`, wenn kein Verweis auf die Fußnote zeigt. */
  readonly number: number | null;
  /** Text der Definition ohne `[^id]:`, auf eine Zeile gebracht. */
  readonly text: string;
  /** Anfang der Definition im Text. */
  readonly offset: number;
  /** Anfänge der Verweise im Text, in Textreihenfolge. */
  readonly references: readonly number[];
}

/** Ein Verweis, zu dem es keine Definition gibt. */
export interface MissingFootnote {
  readonly id: string;
  readonly references: readonly number[];
}

export interface FootnoteList {
  readonly footnotes: readonly FootnoteEntry[];
  readonly missing: readonly MissingFootnote[];
}

const EXCERPT_LENGTH = 160;

function definitionText(text: string, from: number, to: number): string {
  const body = text
    .slice(from, to)
    .replace(/^\[\^[^\]]+\]:\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return body.length > EXCERPT_LENGTH ? `${body.slice(0, EXCERPT_LENGTH - 1)}…` : body;
}

/**
 * Fußnoten einer Notiz (Bauplan 5, P4: footnotes), nummeriert in der Reihenfolge ihres ersten
 * Verweises wie in der Leseansicht. Definitionen ohne Verweis folgen am Ende, Verweise ohne
 * Definition stehen getrennt; beides sind meist Tippfehler, deshalb zeigt die Liste sie an.
 */
export function footnoteList(metadata: CachedMetadata | null, text: string): FootnoteList {
  const references = new Map<string, number[]>();
  for (const ref of metadata?.footnoteRefs ?? []) {
    const list = references.get(ref.id) ?? [];
    list.push(ref.position.start.offset);
    references.set(ref.id, list);
  }
  const order = [...references.keys()];
  const defined = new Set<string>();
  const footnotes = (metadata?.footnotes ?? [])
    .filter((footnote) => {
      // Doppelte Definitionen: Es gilt die erste, wie beim Rendern.
      if (defined.has(footnote.id)) return false;
      defined.add(footnote.id);
      return true;
    })
    .map((footnote) => {
      const position = order.indexOf(footnote.id);
      return {
        id: footnote.id,
        number: position === -1 ? null : position + 1,
        text: definitionText(text, footnote.position.start.offset, footnote.position.end.offset),
        offset: footnote.position.start.offset,
        references: references.get(footnote.id) ?? [],
      };
    });
  // Nummern nur für Fußnoten mit Definition und Verweis, ohne Lücken.
  const numbered = footnotes
    .filter((entry) => entry.number !== null)
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
    .map((entry, index) => ({ ...entry, number: index + 1 }));
  const unreferenced = footnotes.filter((entry) => entry.number === null);
  const missing = order
    .filter((id) => !defined.has(id))
    .map((id) => ({ id, references: references.get(id) ?? [] }));
  return { footnotes: [...numbered, ...unreferenced], missing };
}

/**
 * Der nächste Verweis nach `cursor`, am Ende wieder der erste: Wiederholtes Klicken springt so
 * nacheinander zu allen Stellen.
 */
export function nextReference(references: readonly number[], cursor: number | null): number | null {
  if (references.length === 0) return null;
  if (cursor === null) return references[0] ?? null;
  return references.find((offset) => offset > cursor) ?? references[0] ?? null;
}
