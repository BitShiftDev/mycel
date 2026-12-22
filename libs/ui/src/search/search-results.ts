import type { SearchExcerpt, SearchHit, VaultFile } from '@mycel/core';

/** Sortierung der Trefferliste, wie im Menü der Suchansicht angeboten. */
export type SearchSortOrder =
  'name-asc' | 'name-desc' | 'mtime-desc' | 'mtime-asc' | 'ctime-desc' | 'ctime-asc';

export const SEARCH_SORT_LABELS: Readonly<Record<SearchSortOrder, string>> = {
  'name-asc': 'Dateiname (A bis Z)',
  'name-desc': 'Dateiname (Z bis A)',
  'mtime-desc': 'Geändert (neueste zuerst)',
  'mtime-asc': 'Geändert (älteste zuerst)',
  'ctime-desc': 'Erstellt (neueste zuerst)',
  'ctime-asc': 'Erstellt (älteste zuerst)',
};

/** Ein Stück einer Textstelle: Treffer werden hervorgehoben. */
export interface ExcerptPart {
  readonly text: string;
  readonly match: boolean;
}

/** Eine Textstelle, fertig zum Anzeigen. */
export interface ExcerptItem {
  readonly parts: readonly ExcerptPart[];
  /** Erster Treffer der Stelle, als Bereich in der Notiz; Ziel beim Anklicken. */
  readonly from: number;
  readonly to: number;
  /** Seite ab 1 bei einem PDF; dann ist sie das Ziel beim Anklicken. */
  readonly page?: number;
}

/** Eine Notiz oder ein PDF in der Trefferliste. */
export interface SearchResultItem {
  readonly path: string;
  readonly name: string;
  readonly folder: string;
  readonly matchCount: number;
  readonly excerpts: readonly ExcerptItem[];
  /** Treffer, die nicht als Textstelle mitkamen. */
  readonly hiddenMatches: number;
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Zerlegt eine Textstelle in normale und hervorgehobene Stücke; gekürzte Enden mit `…`. */
export function excerptParts(excerpt: SearchExcerpt): ExcerptPart[] {
  const parts: ExcerptPart[] = [];
  let position = 0;
  const push = (text: string, match: boolean) => {
    if (text !== '') parts.push({ text, match });
  };
  for (const [from, to] of excerpt.matches) {
    push(excerpt.text.slice(position, from), false);
    push(excerpt.text.slice(from, to), true);
    position = to;
  }
  push(excerpt.text.slice(position), false);
  if (excerpt.clippedStart) parts.unshift({ text: '…', match: false });
  if (excerpt.clippedEnd) parts.push({ text: '…', match: false });
  return parts;
}

function toItem(hit: SearchHit, file: VaultFile): SearchResultItem {
  const slash = hit.path.lastIndexOf('/');
  const excerpts = hit.excerpts.map((excerpt) => {
    const [from, to] = excerpt.matches[0] ?? [0, 0];
    return {
      parts: excerptParts(excerpt),
      from: excerpt.offset + from,
      to: excerpt.offset + to,
      ...(excerpt.page === undefined ? {} : { page: excerpt.page }),
    };
  });
  const shown = hit.excerpts.reduce((sum, excerpt) => sum + excerpt.matches.length, 0);
  return {
    path: hit.path,
    name: file.extension === 'md' ? file.basename : file.name,
    folder: slash === -1 ? '' : hit.path.slice(0, slash),
    matchCount: hit.matchCount,
    excerpts,
    hiddenMatches: Math.max(0, hit.matchCount - shown),
  };
}

/**
 * Macht aus den Treffern der Suche die Liste der Ansicht, sortiert wie gewählt. Dateien, die der
 * Vault nicht mehr kennt, fallen weg.
 */
export function searchResultItems(
  hits: readonly SearchHit[],
  getFile: (path: string) => VaultFile | null,
  order: SearchSortOrder,
): SearchResultItem[] {
  const entries: { item: SearchResultItem; file: VaultFile }[] = [];
  for (const hit of hits) {
    const file = getFile(hit.path);
    if (file) entries.push({ item: toItem(hit, file), file });
  }
  const byName = (a: (typeof entries)[0], b: (typeof entries)[0]) =>
    collator.compare(a.item.name, b.item.name) || collator.compare(a.item.path, b.item.path);
  const compare: Record<
    SearchSortOrder,
    (a: (typeof entries)[0], b: (typeof entries)[0]) => number
  > = {
    'name-asc': byName,
    'name-desc': (a, b) => byName(b, a),
    'mtime-desc': (a, b) => b.file.stat.mtime - a.file.stat.mtime || byName(a, b),
    'mtime-asc': (a, b) => a.file.stat.mtime - b.file.stat.mtime || byName(a, b),
    'ctime-desc': (a, b) => b.file.stat.ctime - a.file.stat.ctime || byName(a, b),
    'ctime-asc': (a, b) => a.file.stat.ctime - b.file.stat.ctime || byName(a, b),
  };
  return entries.sort(compare[order]).map((entry) => entry.item);
}
