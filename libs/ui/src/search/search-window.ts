import type { SearchResultItem } from './search-results';

/**
 * Fensterung der Trefferliste (Bauplan 10, Schritt 5): Bei einem Wort, das in fast jeder Notiz
 * steht, zeichnete die Ansicht 9.670 Dateien samt Textstellen. Das dauerte knapp 5 s und
 * trieb den Renderer auf über 5 GB. Jetzt stehen nur die Dateien im DOM, die im Sichtbereich
 * liegen, plus ein Rand; davor und danach hält ein Polster die Höhe.
 *
 * Die Höhen sind ungleich (zugeklappt, eine bis zwanzig Textstellen, Umbruch), darum kommen sie
 * aus Messungen des DOM und bis dahin aus einer Schätzung. Die Funktionen hier sind rein und
 * brauchen kein DOM.
 */

/** Wie weit über den Sichtbereich hinaus gezeichnet wird, in Pixeln, je Seite. */
export const WINDOW_OVERSCAN_PX = 600;
/** Mindestzahl gezeichneter Dateien, auch wenn die Höhe des Bereichs noch unbekannt ist. */
export const WINDOW_MIN_ITEMS = 40;
/** Bis zu dieser Zahl wird nicht gefenstert: Die Liste ist klein, und alles bleibt erreichbar. */
export const WINDOW_ALL_BELOW = 60;
/** Annahme für die Höhe des Bereichs, solange sie nicht gemessen ist. */
export const WINDOW_FALLBACK_VIEWPORT_PX = 800;

/** Geschätzte Höhen in Pixeln (Zeile der Datei, Rahmen der Textstellen, eine Textstelle). */
const TITLE_ROW_PX = 28;
const MATCHES_FRAME_PX = 10;
const EXCERPT_PX = 44;

export interface ResultWindow {
  /** Erste gezeichnete Datei. */
  readonly start: number;
  /** Eine hinter der letzten gezeichneten Datei. */
  readonly end: number;
  /** Höhe aller Dateien vor `start`. */
  readonly before: number;
  /** Höhe aller Dateien ab `end`. */
  readonly after: number;
}

/** Höhe einer Datei, solange sie nicht gemessen ist. */
export function estimateItemHeight(item: SearchResultItem, collapsed: boolean): number {
  if (collapsed || item.excerpts.length === 0) return TITLE_ROW_PX;
  const rows = item.excerpts.length + (item.hiddenMatches > 0 ? 1 : 0);
  return TITLE_ROW_PX + MATCHES_FRAME_PX + rows * EXCERPT_PX;
}

/**
 * Obere Kante jeder Datei, in Pixeln ab Listenanfang; das letzte Element ist die Gesamthöhe.
 * Länge `count + 1`.
 */
export function buildOffsets(count: number, heightAt: (index: number) => number): Float64Array {
  const offsets = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) offsets[i + 1] = (offsets[i] ?? 0) + heightAt(i);
  return offsets;
}

/** Kleinster Index in `[low, high]` mit `offsets[index] >= value`; `high`, wenn es keinen gibt. */
function firstAtLeast(offsets: Float64Array, value: number, low: number, high: number): number {
  let lo = low;
  let hi = high;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((offsets[mid] ?? 0) >= value) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * Welche Dateien gezeichnet werden, wenn `viewTop` bis `viewBottom` (Pixel ab Listenanfang)
 * zu sehen sind. Bei kleinen Listen sind es alle.
 */
export function visibleWindow(
  offsets: Float64Array,
  viewTop: number,
  viewBottom: number,
  overscan = WINDOW_OVERSCAN_PX,
): ResultWindow {
  const count = offsets.length - 1;
  const total = offsets[count] ?? 0;
  if (count <= WINDOW_ALL_BELOW) return { start: 0, end: count, before: 0, after: 0 };
  // Erste Datei, die noch in den Rand hineinreicht: ihre Unterkante liegt unter dem Rand.
  const from = Math.max(0, viewTop - overscan);
  const start = Math.min(count - 1, Math.max(0, firstAtLeast(offsets, from, 0, count) - 1));
  const to = Math.max(viewBottom, viewTop) + overscan;
  const end = Math.min(
    count,
    Math.max(firstAtLeast(offsets, to, start, count), start + WINDOW_MIN_ITEMS),
  );
  return { start, end, before: offsets[start] ?? 0, after: total - (offsets[end] ?? total) };
}

/** Dasselbe Fenster, aber mindestens bis `minEnd` (etwa damit die Tabulatortaste weiterkommt). */
export function extendWindow(
  offsets: Float64Array,
  window: ResultWindow,
  minEnd: number,
): ResultWindow {
  const count = offsets.length - 1;
  const end = Math.min(count, Math.max(window.end, minEnd));
  if (end === window.end) return window;
  return { ...window, end, after: (offsets[count] ?? 0) - (offsets[end] ?? 0) };
}
