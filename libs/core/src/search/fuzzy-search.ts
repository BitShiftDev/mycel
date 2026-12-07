/**
 * Unscharfe und einfache Textsuche für Befehlspalette, Quick Switcher und Plugins
 * (`prepareFuzzySearch`, `prepareSimpleSearch`; Bauplan 5, P2: „Fuzzy-Suche“).
 *
 * Die Form der Ergebnisse folgt `obsidian.d.ts`; Bewertung und Algorithmus sind eigene. Ein höherer
 * `score` ist besser; Werte sind nur innerhalb derselben Suche vergleichbar.
 */

/** Ein Treffer als Bereich `[von, bis)` im durchsuchten Text. */
export type SearchMatchPart = [number, number];
export type SearchMatches = SearchMatchPart[];

export interface SearchResult {
  score: number;
  matches: SearchMatches;
}

export interface SearchResultContainer {
  match: SearchResult;
}

export type SearchFunction = (text: string) => SearchResult | null;

/** Punkte je getroffenem Zeichen. */
const CHAR_SCORE = 1;
/** Zusatz, wenn ein Treffer direkt an den vorigen anschließt. */
const CONSECUTIVE_BONUS = 1;
/** Zusatz für einen Treffer am Wortanfang (nach Leerzeichen, `/`, `-`, `_`, `.`). */
const WORD_START_BONUS = 0.8;
/** Zusatz für einen Treffer an einer Binnenmajuskel (`camelCase`). */
const CAMEL_BONUS = 0.6;
/** Abzug je übersprungenem Zeichen zwischen zwei Treffern. */
const GAP_PENALTY = 0.05;
/** Abzug je Zeichen vor dem ersten Treffer. */
const LEADING_PENALTY = 0.02;
/**
 * Abzug für ein Zeichen, das mitten im Wort eine neue Lücke aufreißt (weder Wortanfang noch
 * Anschluss an den vorigen Treffer). So gewinnen Zuordnungen, die in Wortanfängen und
 * zusammenhängenden Stücken landen, statt verstreute Einzelbuchstaben zu sammeln.
 */
const SCATTER_PENALTY = 0.7;
/** Abzug je Zeichen Textlänge: Bei sonst gleicher Güte gewinnt der kürzere Text. */
const LENGTH_PENALTY = 0.005;

const SEPARATORS = new Set([' ', '/', '\\', '-', '_', '.', '(', '[', '{', '"', "'", ':', ',']);

function isUpper(char: string): boolean {
  return char !== char.toLowerCase() && char === char.toUpperCase();
}

function positionBonus(text: string, index: number): number {
  if (index === 0) return WORD_START_BONUS;
  const previous = text[index - 1] ?? '';
  if (SEPARATORS.has(previous)) return WORD_START_BONUS;
  const current = text[index] ?? '';
  if (isUpper(current) && !isUpper(previous)) return CAMEL_BONUS;
  return 0;
}

/** Fasst Einzelpositionen zu zusammenhängenden Bereichen zusammen. */
function toRanges(positions: readonly number[]): SearchMatches {
  const ranges: SearchMatches = [];
  for (const position of positions) {
    const last = ranges.at(-1);
    if (last && last[1] === position) last[1] = position + 1;
    else ranges.push([position, position + 1]);
  }
  return ranges;
}

/**
 * Lässt Einzelbuchstaben mitten im Wort aus den Treffern weg: Sie färben in der Liste verstreute
 * Zeichen ein („Dateimanager“: n, e, n …) und helfen beim Lesen nicht. Wortanfänge und Stücke ab
 * zwei Zeichen bleiben. Bliebe nichts übrig, gelten alle Treffer (Bauplan 9.1, Punkt 3, Befund 4).
 */
function calmRanges(text: string, ranges: SearchMatches): SearchMatches {
  const calm = ranges.filter(([start, end]) => end - start > 1 || positionBonus(text, start) > 0);
  return calm.length > 0 ? calm : ranges;
}

/**
 * Unscharfe Suche: Alle Zeichen der Anfrage (ohne Leerzeichen) müssen in dieser Reihenfolge im
 * Text vorkommen, Groß- und Kleinschreibung zählt nicht. Unter allen möglichen Zuordnungen wählt
 * die Suche die beste: zusammenhängende Treffer, Wortanfänge und frühe Positionen zählen mehr.
 *
 * Laufzeit O(Anfrage × Text); für einige Tausend Texte je Tastendruck schnell genug.
 */
export function prepareFuzzySearch(query: string): SearchFunction {
  const needle = query.replace(/\s+/g, '').toLowerCase();
  if (needle.length === 0) return () => ({ score: 0, matches: [] });

  return (text) => {
    const n = text.length;
    const q = needle.length;
    if (q > n) return null;
    const lower = text.toLowerCase();
    // Schnelle Vorprüfung: kommen alle Zeichen überhaupt in Reihenfolge vor?
    let probe = 0;
    for (const char of needle) {
      probe = lower.indexOf(char, probe);
      if (probe < 0) return null;
      probe += 1;
    }
    // Nur wenn die Kleinschreibung die Länge erhält, stimmen Positionen mit dem Original überein.
    const haystack = lower.length === n ? lower : text;

    // best[i * n + j]: beste Bewertung, wenn Zeichen i der Anfrage an Position j steht.
    const best = new Float64Array(q * n).fill(Number.NEGATIVE_INFINITY);
    const from = new Int32Array(q * n).fill(-1);

    for (let j = 0; j < n; j++) {
      if (haystack[j] === needle[0]) {
        best[j] = CHAR_SCORE + positionBonus(text, j) - LEADING_PENALTY * j;
      }
    }
    for (let i = 1; i < q; i++) {
      const row = i * n;
      const previousRow = row - n;
      // Bestes (best[i-1][k] + GAP_PENALTY * k) für k ≤ j - 2, also mit Lücke vor j.
      let gapBest = Number.NEGATIVE_INFINITY;
      let gapFrom = -1;
      for (let j = 1; j < n; j++) {
        if (j >= 2) {
          const candidate = (best[previousRow + j - 2] ?? 0) + GAP_PENALTY * (j - 2);
          if (candidate > gapBest) {
            gapBest = candidate;
            gapFrom = j - 2;
          }
        }
        if (haystack[j] !== needle[i]) continue;
        const own = CHAR_SCORE + positionBonus(text, j);
        const adjacent = (best[previousRow + j - 1] ?? 0) + CONSECUTIVE_BONUS;
        const scatter = positionBonus(text, j) === 0 ? SCATTER_PENALTY : 0;
        const withGap = gapBest - GAP_PENALTY * (j - 1) - scatter;
        if (adjacent >= withGap && adjacent > Number.NEGATIVE_INFINITY) {
          best[row + j] = adjacent + own;
          from[row + j] = j - 1;
        } else if (withGap > Number.NEGATIVE_INFINITY) {
          best[row + j] = withGap + own;
          from[row + j] = gapFrom;
        }
      }
    }

    const lastRow = (q - 1) * n;
    let end = -1;
    let score = Number.NEGATIVE_INFINITY;
    for (let j = 0; j < n; j++) {
      const value = best[lastRow + j] ?? Number.NEGATIVE_INFINITY;
      if (value > score) {
        score = value;
        end = j;
      }
    }
    if (end < 0) return null;

    const positions: number[] = [];
    for (let i = q - 1, j = end; i >= 0 && j >= 0; i--) {
      positions.push(j);
      j = from[i * n + j] ?? -1;
    }
    positions.reverse();
    return { score: score - LENGTH_PENALTY * n, matches: calmRanges(text, toRanges(positions)) };
  };
}

/**
 * Einfache Suche: Jedes durch Leerzeichen getrennte Wort der Anfrage muss als Teilzeichenkette im
 * Text stehen, Groß- und Kleinschreibung zählt nicht. Treffer sind alle Vorkommen der Wörter;
 * frühe erste Treffer und kurze Texte bewerten höher.
 */
export function prepareSimpleSearch(query: string): SearchFunction {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return () => ({ score: 0, matches: [] });

  return (text) => {
    const lower = text.toLowerCase();
    if (lower.length !== text.length) return null;
    const positions: [number, number][] = [];
    let first = Number.POSITIVE_INFINITY;
    for (const word of words) {
      let index = lower.indexOf(word);
      if (index < 0) return null;
      first = Math.min(first, index);
      while (index >= 0) {
        positions.push([index, index + word.length]);
        index = lower.indexOf(word, index + word.length);
      }
    }
    positions.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const matches: SearchMatches = [];
    for (const [start, end] of positions) {
      const last = matches.at(-1);
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else matches.push([start, end]);
    }
    return { score: -LEADING_PENALTY * first - LENGTH_PENALTY * text.length, matches };
  };
}

/** Sortiert Ergebnisse absteigend nach Bewertung; gleich gute behalten ihre Reihenfolge. */
export function sortSearchResults(results: SearchResultContainer[]): void {
  results.sort((a, b) => b.match.score - a.match.score);
}
