/** Ein Eintrag aus MathJax' `OperatorDictionary.RANGES`: von, bis, TeX-Klasse, Knoten, Variante. */
export type MathJaxRange = [number, number, number, string, string?];

/** `TEXCLASS.ORD` in MathJax: gewöhnliches Zeichen ohne Abstände wie bei Operatoren. */
const TEXCLASS_ORD = 0;

/**
 * Füllt die Lücken in MathJax' Unicode-Bereichstabelle, in place.
 *
 * MathJax 3.2.2 liest im TeX-Eingang für jedes sonstige Zeichen `getRange(zeichen)[4]`, ohne zu
 * prüfen, ob es einen Bereich gab. Zeichen in einer Lücke der Tabelle, etwa `€` (U+20AC, Block
 * Währungszeichen), lassen die ganze Formel mit „Cannot read properties of null (reading '4')“
 * scheitern. Lücken gelten danach als gewöhnliches, aufrechtes Zeichen (`ORD`, `mo`), wie TeX
 * unbekannte Zeichen setzt. `getRange` liest die Tabelle bei jedem Aufruf, deshalb genügt es, das
 * Array zu ändern. Die Tabelle ist nach Anfang sortiert und überlappt nicht.
 *
 * @returns die Zahl der gefüllten Lücken (0 beim zweiten Aufruf)
 */
export function fillMathJaxRangeGaps(ranges: MathJaxRange[]): number {
  const filled: MathJaxRange[] = [];
  let next = 0;
  for (const range of ranges) {
    if (range[0] > next) filled.push([next, range[0] - 1, TEXCLASS_ORD, 'mo']);
    filled.push(range);
    next = Math.max(next, range[1] + 1);
  }
  const added = filled.length - ranges.length;
  if (added > 0) ranges.splice(0, ranges.length, ...filled);
  return added;
}
