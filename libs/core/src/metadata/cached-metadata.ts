/**
 * Form der Metadaten einer Notiz, wie sie die Plugin-API als `CachedMetadata` beschreibt
 * (`obsidian.d.ts`, Bauplan 6.2, Stufe 1). Die Namen sind Schnittstelle, weil Plugins wie Dataview
 * und Tasks genau diese Felder lesen; erzeugt werden sie vom eigenen Parser in `@mycel/markdown`.
 *
 * Alle Daten sind reine JSON-Werte, damit sie unverändert aus dem Worker kommen können
 * (Bauplan 5, P2: „Parser + Index im Worker“).
 */

/** Stelle im Text: Zeile und Spalte ab 0, `offset` in UTF-16-Einheiten ab Dateianfang. */
export interface Loc {
  line: number;
  col: number;
  offset: number;
}

/** Bereich im Text, Ende exklusiv. */
export interface Pos {
  start: Loc;
  end: Loc;
}

export interface CacheItem {
  position: Pos;
}

/** Verweis auf eine andere Datei, wie er im Text steht. */
export interface Reference {
  /** Ziel ohne Klammern und Alias, etwa `Notiz#Abschnitt`; bei Markdown-Links URL-dekodiert. */
  link: string;
  /** Der Verweis, wie er im Text steht, etwa `[[Notiz|Text]]`. */
  original: string;
  /** Angezeigter Text; fehlt, wenn der Verweis keinen eigenen hat. */
  displayText?: string;
}

export interface ReferenceCache extends Reference, CacheItem {}

export type LinkCache = ReferenceCache;

export type EmbedCache = ReferenceCache;

export interface TagCache extends CacheItem {
  /** Mit Raute, etwa `#projekt/alpha`. */
  tag: string;
}

export interface HeadingCache extends CacheItem {
  /** Text ohne Rauten und ohne umgebenden Leerraum. */
  heading: string;
  level: number;
}

export interface SectionCache extends CacheItem {
  /** Block-ID, wenn der Abschnitt eine hat. */
  id?: string;
  type:
    | 'blockquote'
    | 'callout'
    | 'code'
    | 'element'
    | 'footnoteDefinition'
    | 'math'
    | 'heading'
    | 'html'
    | 'list'
    | 'paragraph'
    | 'table'
    | 'text'
    | 'thematicBreak'
    | 'yaml';
}

export interface BlockCache extends CacheItem {
  id: string;
}

export interface ListItemCache extends CacheItem {
  id?: string;
  /** Zeichen zwischen den Klammern einer Aufgabe, `' '` heißt offen; fehlt bei normalen Punkten. */
  task?: string;
  /**
   * Zeile des übergeordneten Punkts. Punkte auf oberster Ebene tragen die negative Zeile des ersten
   * Punkts ihrer Liste, so haben alle Punkte einer Liste denselben Wert.
   */
  parent: number;
}

export interface FootnoteCache extends CacheItem {
  id: string;
}

export interface FootnoteRefCache extends CacheItem {
  id: string;
}

export interface ReferenceLinkCache extends CacheItem {
  /** Kennung in den Klammern, etwa `quelle` bei `[quelle]`. */
  id: string;
  /** Ziel aus der Definition `[quelle]: https://…`. */
  link: string;
}

export interface FrontmatterLinkCache extends Reference {
  /** Schlüssel in der Frontmatter; Listeneinträge als `schlüssel.0`, `schlüssel.1` … */
  key: string;
}

/** Inhalt der YAML-Frontmatter. Werte sind beliebiges JSON, wie es der YAML-Parser liefert. */
export type FrontMatterCache = Record<string, unknown>;

/** Alles, was der Index über eine Notiz weiß. Leere Listen fehlen, wie in der Plugin-API. */
export interface CachedMetadata {
  links?: LinkCache[];
  embeds?: EmbedCache[];
  tags?: TagCache[];
  headings?: HeadingCache[];
  footnotes?: FootnoteCache[];
  footnoteRefs?: FootnoteRefCache[];
  referenceLinks?: ReferenceLinkCache[];
  sections?: SectionCache[];
  listItems?: ListItemCache[];
  frontmatter?: FrontMatterCache;
  frontmatterPosition?: Pos;
  frontmatterLinks?: FrontmatterLinkCache[];
  blocks?: Record<string, BlockCache>;
}
