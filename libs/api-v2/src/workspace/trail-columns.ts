/** Breite eines Streifens in Pixeln; design.css gibt ihm dieselbe (`--mycel-trail-strip-width`). */
export const TRAIL_STRIP_WIDTH = 44;
/** Schmaler wird keine Spalte, solange es mehr als eine gibt. */
export const MIN_COLUMN_WIDTH = 340;
/** Mehr Spalten stehen nie nebeneinander, auch auf breiten Bildschirmen. */
export const MAX_COLUMNS = 2;
/** Streifen nehmen höchstens diesen Anteil der Breite ein, darüber hinaus scrollen sie. */
export const MAX_STRIPS_SHARE = 0.35;

/** Wie viele Spalten eines Pfads aus `count` Tabs in eine Tab-Gruppe dieser Breite passen. */
export function columnsFitting(width: number, count: number): number {
  for (let columns = Math.min(MAX_COLUMNS, count); columns > 1; columns--) {
    const strips = Math.min((count - columns) * TRAIL_STRIP_WIDTH, width * MAX_STRIPS_SHARE);
    if (width - strips >= columns * MIN_COLUMN_WIDTH) return columns;
  }
  return 1;
}

/**
 * Index der ersten offenen Spalte. Der Ausschnitt wandert nur so weit, bis die Spalte mit dem Fokus
 * darin liegt: Ein Klick in eine schon offene Spalte verschiebt nichts unter dem Mauszeiger.
 * `previous` ist der bisherige Anfang, -1 ohne einen.
 */
export function firstColumn(
  count: number,
  columns: number,
  focus: number,
  previous: number,
): number {
  let first = previous < 0 ? focus - columns + 1 : previous;
  first = Math.max(first, focus - columns + 1);
  first = Math.min(first, focus, count - columns);
  return Math.max(0, first);
}
