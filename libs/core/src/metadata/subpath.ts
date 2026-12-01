import type {
  BlockCache,
  CachedMetadata,
  FootnoteCache,
  HeadingCache,
  ListItemCache,
  Loc,
} from './cached-metadata';
import { stripHeading } from './link-text';

/** Bereich, auf den ein Unterpfad zeigt; `end` ist `null`, wenn er bis zum Dateiende reicht. */
export interface SubpathResult {
  start: Loc;
  end: Loc | null;
}

export interface HeadingSubpathResult extends SubpathResult {
  type: 'heading';
  current: HeadingCache;
  /** Nächste Überschrift auf derselben oder einer höheren Ebene; fehlt am Ende der Notiz. */
  next: HeadingCache | undefined;
}

export interface BlockSubpathResult extends SubpathResult {
  type: 'block';
  block: BlockCache;
  /** Der Listenpunkt, wenn der Block einer ist. */
  list?: ListItemCache;
}

export interface FootnoteSubpathResult extends SubpathResult {
  type: 'footnote';
  footnote: FootnoteCache;
}

/** Unterpfad auf eine Fußnote: `#[^1]`. */
const FOOTNOTE_SUBPATH = /^\[\^([^\]]+)\]$/;

/**
 * Löst den Unterpfad eines Links in den Metadaten einer Notiz auf (`resolveSubpath` in
 * `obsidian.d.ts`): `#Abschnitt`, verschachtelt `#Kapitel#Abschnitt`, `#^block` und `#[^1]`.
 * Überschriften werden ohne Satzzeichen und ohne Groß- und Kleinschreibung verglichen.
 *
 * Abgeleitet aus der öffentlichen Beschreibung; mit den Differenztests zu bestätigen
 * (Bauplan 10, Schritt 3).
 */
export function resolveSubpath(
  cache: CachedMetadata,
  subpath: string,
): HeadingSubpathResult | BlockSubpathResult | FootnoteSubpathResult | null {
  const path = subpath.startsWith('#') ? subpath.slice(1) : subpath;
  if (path.startsWith('^')) return resolveBlock(cache, path.slice(1));
  const footnote = FOOTNOTE_SUBPATH.exec(path);
  if (footnote) return resolveFootnote(cache, footnote[1] ?? '');
  return resolveHeading(
    cache,
    path.split('#').filter((part) => part.trim() !== ''),
  );
}

function resolveBlock(cache: CachedMetadata, id: string): BlockSubpathResult | null {
  const blocks = cache.blocks ?? {};
  const block = blocks[id] ?? blocks[id.toLowerCase()];
  if (!block) return null;
  const result: BlockSubpathResult = {
    type: 'block',
    block,
    start: block.position.start,
    end: block.position.end,
  };
  const list = cache.listItems?.find(
    (item) => item.position.start.offset === block.position.start.offset,
  );
  if (list) result.list = list;
  return result;
}

function resolveFootnote(cache: CachedMetadata, id: string): FootnoteSubpathResult | null {
  const footnote = cache.footnotes?.find((item) => item.id === id);
  if (!footnote) return null;
  return {
    type: 'footnote',
    footnote,
    start: footnote.position.start,
    end: footnote.position.end,
  };
}

/** Jeder Teil muss eine Überschrift nach der vorigen und tiefer als sie treffen. */
function resolveHeading(cache: CachedMetadata, parts: string[]): HeadingSubpathResult | null {
  const headings = cache.headings ?? [];
  if (parts.length === 0) return null;
  const wanted = parts.map(normalize);
  // Der erste Teil sucht in der ganzen Notiz, jeder weitere nur unterhalb des vorigen.
  let index = -1;
  let level = 0;
  let limit = headings.length;
  for (const part of wanted) {
    let found = -1;
    for (let i = index + 1; i < limit; i++) {
      const heading = headings[i];
      if (!heading || heading.level <= level) break;
      if (normalize(heading.heading) === part) {
        found = i;
        break;
      }
    }
    if (found < 0) return null;
    index = found;
    level = headings[found]?.level ?? 0;
    limit = nextIndex(headings, found);
  }
  const current = headings[index];
  if (!current) return null;
  const next = headings[nextIndex(headings, index)];
  return {
    type: 'heading',
    current,
    next,
    start: current.position.start,
    end: next ? next.position.start : null,
  };
}

/** Index der nächsten Überschrift auf derselben oder einer höheren Ebene. */
function nextIndex(headings: readonly HeadingCache[], index: number): number {
  const level = headings[index]?.level ?? 0;
  for (let i = index + 1; i < headings.length; i++) {
    if ((headings[i]?.level ?? 0) <= level) return i;
  }
  return headings.length;
}

function normalize(heading: string): string {
  return stripHeading(heading).toLowerCase();
}
