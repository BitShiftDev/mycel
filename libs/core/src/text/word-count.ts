/** Ergebnis einer Zählung; Zeichen sind Unicode-Codepunkte, nicht UTF-16-Einheiten. */
export interface TextCounts {
  readonly words: number;
  readonly characters: number;
  /** Zeichen ohne Leerraum (Leerzeichen, Tabs, Zeilenumbrüche). */
  readonly charactersWithoutSpaces: number;
}

/**
 * Schriften ohne Leerzeichen zwischen Wörtern: Jedes Zeichen zählt als ein Wort, sonst wäre ein
 * ganzer chinesischer Absatz ein einziges Wort. Hangul trennt Wörter mit Leerzeichen und fehlt
 * deshalb hier.
 */
const SPACELESS_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

/**
 * Ein Wort: Buchstaben, Ziffern und Zeichen mit Akzent, verbunden höchstens durch Apostroph,
 * Bindestrich, Unterstrich oder Punkt zwischen zwei Wortzeichen („don’t“, „E-Mail“, „3.5“).
 * Markdown-Zeichen wie `#`, `**` oder `-` am Zeilenanfang zählen damit nicht als Wörter.
 */
const WORD = /[\p{L}\p{N}\p{M}]+(?:['’\-_.][\p{L}\p{N}\p{M}]+)*/gu;

/** Frontmatter am Anfang der Notiz, auch leer (`---` direkt gefolgt von `---`). */
const FRONTMATTER = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

function countMatches(text: string, pattern: RegExp): number {
  let count = 0;
  pattern.lastIndex = 0;
  while (pattern.exec(text)) count++;
  return count;
}

/** Zählt Wörter und Zeichen eines beliebigen Texts, etwa einer Auswahl im Editor. */
export function countText(text: string): TextCounts {
  let characters = 0;
  let spaces = 0;
  for (const char of text) {
    characters++;
    if (/\s/.test(char)) spaces++;
  }
  const spaceless = countMatches(text, SPACELESS_SCRIPT);
  const rest = spaceless > 0 ? text.replace(SPACELESS_SCRIPT, ' ') : text;
  return {
    words: spaceless + countMatches(rest, WORD),
    characters,
    charactersWithoutSpaces: characters - spaces,
  };
}

/**
 * Zählt eine ganze Notiz ohne ihre Frontmatter (Bauplan 5, P4: Wortzähler). Eigenschaften sind
 * Daten, kein Text; der Wortzähler von Obsidian zählt sie mit, hier bewusst nicht.
 */
export function countNote(text: string): TextCounts {
  return countText(text.replace(FRONTMATTER, ''));
}

/** Geschätzte Lesezeit in ganzen Minuten bei 200 Wörtern je Minute, mindestens eine. */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 200));
}
