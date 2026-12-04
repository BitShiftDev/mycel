import { readingMinutes, type TextCounts } from '@mycel/api-v2';

const number = new Intl.NumberFormat('de');

function plural(count: number, one: string, many: string): string {
  return `${number.format(count)} ${count === 1 ? one : many}`;
}

export interface WordCountLabel {
  /** Kurzer Text in der Statusleiste. */
  readonly text: string;
  /** Ausführlich für Tooltip und Screenreader. */
  readonly detail: string;
}

/**
 * Beschriftung des Wortzählers (Bauplan 5, P4: word-count). Mit Auswahl zählt sie die Auswahl und
 * nennt das Ganze dazu, statt wie Obsidian die Gesamtzahl einfach zu ersetzen.
 */
export function wordCountLabel(note: TextCounts, selection: TextCounts | null): WordCountLabel {
  const words = plural(note.words, 'Wort', 'Wörter');
  const characters = plural(note.characters, 'Zeichen', 'Zeichen');
  const total =
    `${words}, ${characters} (${number.format(note.charactersWithoutSpaces)} ohne Leerzeichen), ` +
    `Lesezeit etwa ${plural(readingMinutes(note.words), 'Minute', 'Minuten')}`;
  if (!selection) {
    return { text: `${words} · ${characters}`, detail: total };
  }
  const selected = `${plural(selection.words, 'Wort', 'Wörter')} · ${plural(
    selection.characters,
    'Zeichen',
    'Zeichen',
  )}`;
  return {
    text: `Auswahl: ${selected} von ${number.format(note.words)}`,
    detail: `Auswahl: ${selected}. Ganze Notiz: ${total}`,
  };
}
