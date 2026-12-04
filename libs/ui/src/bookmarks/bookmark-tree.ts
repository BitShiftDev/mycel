import { isGroupBookmark, type BookmarkItem, type GroupBookmark } from '@mycel/api-v2';

/** Eine sichtbare Zeile der Lesezeichen. */
export interface BookmarkRow {
  readonly item: BookmarkItem;
  readonly depth: number;
  /** Gruppe, in der der Eintrag steht; `null` oben. */
  readonly parent: GroupBookmark | null;
}

/** Die Einträge als flache Liste mit Einrückung, ohne den Inhalt zugeklappter Gruppen. */
export function bookmarkRows(
  items: readonly BookmarkItem[],
  collapsed: ReadonlySet<BookmarkItem>,
  depth = 0,
  parent: GroupBookmark | null = null,
): BookmarkRow[] {
  return items.flatMap((item) => {
    const row: BookmarkRow = { item, depth, parent };
    if (!isGroupBookmark(item) || collapsed.has(item)) return [row];
    return [row, ...bookmarkRows(item.items, collapsed, depth + 1, item)];
  });
}

/** Wohin ein gezogener Eintrag fällt, bezogen auf die Zeile unter dem Mauszeiger. */
export type DropPosition = 'before' | 'after' | 'inside';

/**
 * Ablageort aus der Höhe in der Zeile: obere Hälfte davor, untere danach. Bei Gruppen ist die
 * Mitte (die halbe Zeile) „hinein“, damit sich alle drei Ziele mit großer Trefferfläche treffen
 * lassen.
 */
export function dropPosition(offsetY: number, height: number, isGroup: boolean): DropPosition {
  const ratio = height > 0 ? offsetY / height : 0;
  if (isGroup) {
    if (ratio < 0.25) return 'before';
    if (ratio > 0.75) return 'after';
    return 'inside';
  }
  return ratio < 0.5 ? 'before' : 'after';
}

/** Alle Gruppen in Anzeigereihenfolge, mit Tiefe; etwa als Ziele für „Verschieben nach“. */
export function bookmarkGroups(
  items: readonly BookmarkItem[],
  depth = 0,
): { readonly group: GroupBookmark; readonly depth: number }[] {
  return items.flatMap((item) =>
    isGroupBookmark(item) ? [{ group: item, depth }, ...bookmarkGroups(item.items, depth + 1)] : [],
  );
}

/** Ob `candidate` in `group` steckt, auch tiefer. */
export function containsBookmark(group: GroupBookmark, candidate: BookmarkItem): boolean {
  return group.items.some(
    (item) => item === candidate || (isGroupBookmark(item) && containsBookmark(item, candidate)),
  );
}
