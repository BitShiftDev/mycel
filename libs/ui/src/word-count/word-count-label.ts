import { readingMinutes, type TextCounts } from '@mycel/api-v2';
import { formatNumber, t } from '@mycel/i18n';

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
  const words = t('wordCount.words', { count: note.words });
  const characters = t('wordCount.characters', { count: note.characters });
  const total = t('wordCount.total', {
    words,
    characters,
    withoutSpaces: formatNumber(note.charactersWithoutSpaces),
    minutes: t('wordCount.minutes', { count: readingMinutes(note.words) }),
  });
  if (!selection) {
    return { text: `${words} · ${characters}`, detail: total };
  }
  const selected = `${t('wordCount.words', { count: selection.words })} · ${t(
    'wordCount.characters',
    { count: selection.characters },
  )}`;
  return {
    text: t('wordCount.selection', { selected, words: formatNumber(note.words) }),
    detail: t('wordCount.selectionDetail', { selected, total }),
  };
}
