import type { HeadingCache } from '@mycel/api-v2';
import { currentLanguage } from '@mycel/i18n';

/** Eine Überschrift der Gliederung, fertig zum Anzeigen als flache Liste mit Einrückung. */
export interface OutlineEntry {
  /** Stabil über Änderungen anderer Überschriften: Ebene, Text und Vorkommen. */
  readonly key: string;
  readonly heading: string;
  readonly level: number;
  /** Einrückung: Zahl der übergeordneten Überschriften, nicht `level - 1`. */
  readonly depth: number;
  /** Anfang der Überschrift im Text. */
  readonly offset: number;
  readonly hasChildren: boolean;
}

/**
 * Macht aus den Überschriften einer Notiz die Gliederung. Eingerückt wird nach Verschachtelung,
 * nicht nach Ebene: Auf `#` folgt `###` eine Stufe tiefer, ohne leere Zwischenstufe.
 */
export function outlineEntries(headings: readonly HeadingCache[]): OutlineEntry[] {
  const parents: number[] = [];
  const seen = new Map<string, number>();
  const entries = headings.map((heading) => {
    while (parents.length > 0 && (parents.at(-1) ?? 0) >= heading.level) parents.pop();
    const depth = parents.length;
    parents.push(heading.level);
    const base = `${heading.level}:${heading.heading}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return {
      key: `${base}:${occurrence}`,
      heading: heading.heading,
      level: heading.level,
      depth,
      offset: heading.position.start.offset,
      hasChildren: false,
    };
  });
  return entries.map((entry, index) => ({
    ...entry,
    hasChildren: (entries[index + 1]?.depth ?? -1) > entry.depth,
  }));
}

/**
 * Was die Liste zeigt: ohne Filter alles außer den Kindern zugeklappter Überschriften. Mit Filter
 * die Treffer samt ihren Eltern, damit man sieht, wo sie stehen; Zuklappen gilt dann nicht.
 */
export function visibleOutline(
  entries: readonly OutlineEntry[],
  collapsed: ReadonlySet<string>,
  filter = '',
): OutlineEntry[] {
  const query = filter.trim().toLocaleLowerCase(currentLanguage());
  if (query) {
    const keep = new Set<number>();
    const parents: number[] = [];
    entries.forEach((entry, index) => {
      parents.length = entry.depth;
      if (entry.heading.toLocaleLowerCase(currentLanguage()).includes(query)) {
        for (const parent of parents) keep.add(parent);
        keep.add(index);
      }
      parents[entry.depth] = index;
    });
    return entries.filter((_, index) => keep.has(index));
  }
  const visible: OutlineEntry[] = [];
  let hiddenBelow = Infinity;
  for (const entry of entries) {
    if (entry.depth > hiddenBelow) continue;
    hiddenBelow = collapsed.has(entry.key) ? entry.depth : Infinity;
    visible.push(entry);
  }
  return visible;
}

/** Die Überschrift, in deren Abschnitt `offset` liegt; `null` vor der ersten. */
export function activeOutlineEntry(
  entries: readonly OutlineEntry[],
  offset: number | null,
): OutlineEntry | null {
  if (offset === null) return null;
  let active: OutlineEntry | null = null;
  for (const entry of entries) {
    if (entry.offset > offset) break;
    active = entry;
  }
  return active;
}

/**
 * Die sichtbare Zeile für die aktuelle Überschrift: sie selbst oder, wenn sie zugeklappt unter
 * einer anderen liegt, die nächste sichtbare darüber.
 */
export function visibleActiveEntry(
  visible: readonly OutlineEntry[],
  active: OutlineEntry | null,
): OutlineEntry | null {
  if (!active) return null;
  let found: OutlineEntry | null = null;
  for (const entry of visible) {
    if (entry.offset > active.offset) break;
    found = entry;
  }
  return found;
}
