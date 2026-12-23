/**
 * Lage der Zeiger-Position zwischen den Kanten einer Tabelle, längs einer Achse. `edges` sind die
 * Kanten in aufsteigender Reihenfolge: Bei drei Spalten vier, die erste links, die letzte rechts.
 */

/** Zeile oder Spalte unter der Stelle; außerhalb der Tabelle die nächste. */
export function slotAt(edges: readonly number[], position: number): number {
  const last = edges.length - 2;
  for (let index = 0; index < last; index++) if (position < edges[index + 1]!) return index;
  return Math.max(last, 0);
}

/** Nummer der nächsten Kante. */
export function gapAt(edges: readonly number[], position: number): number {
  let nearest = 0;
  edges.forEach((edge, index) => {
    if (Math.abs(edge - position) < Math.abs(edges[nearest]! - position)) nearest = index;
  });
  return nearest;
}
