import { currentLanguage } from './texts';
import { LANGUAGES, type Language } from './language';

/** Wörter, die Mycel in den Vault schreibt. */
export interface VaultWords {
  /** Name der Notiz mit den Terminen eines Ordners, ohne Endung, und ihre Überschrift. */
  readonly lessonNote: string;
  /** Spalten der Tabelle darin. */
  readonly lessonColumns: Readonly<
    Record<'number' | 'date' | 'topic' | 'script' | 'notes' | 'summary' | 'exercise', string>
  >;
  /** Eigenschaft mit dem Tag der Prüfung. */
  readonly exam: string;
  /** Anfang des Namens neuer Notizen zu einem Termin. */
  readonly newNotes: Readonly<Record<'notes' | 'summary', string>>;
  readonly inboxFolder: string;
  readonly calendarFolder: string;
  /** Kalender mit eigenen Terminen, ohne Endung. */
  readonly ownCalendar: string;
  /** Name für eine Datei, von deren Namen nichts übrig bleibt. */
  readonly file: string;
}

/**
 * Anders als die übrigen Texte sind sie Daten: Der Vault behält sie, wenn die Sprache der Oberfläche
 * wechselt. Deshalb sind immer alle Sprachen da. Gelesen werden alle, geschrieben wird, was schon
 * im Vault steht, sonst {@link newVaultWords}.
 */
export const VAULT_WORDS: Readonly<Record<Language, VaultWords>> = {
  de: {
    lessonNote: 'Termine',
    lessonColumns: {
      number: 'Termin',
      date: 'Datum',
      topic: 'Thema',
      script: 'Skript',
      notes: 'Mitschrift',
      summary: 'Zusammenfassung',
      exercise: 'Übung',
    },
    exam: 'klausur',
    newNotes: { notes: 'Mitschrift', summary: 'Zusammenfassung' },
    inboxFolder: 'Eingang',
    calendarFolder: 'Kalender',
    ownCalendar: 'Eigene Termine',
    file: 'Datei',
  },
  en: {
    lessonNote: 'Sessions',
    lessonColumns: {
      number: 'Session',
      date: 'Date',
      topic: 'Topic',
      script: 'Slides',
      notes: 'Notes',
      summary: 'Summary',
      exercise: 'Exercise',
    },
    exam: 'exam',
    newNotes: { notes: 'Notes', summary: 'Summary' },
    inboxFolder: 'Inbox',
    calendarFolder: 'Calendar',
    ownCalendar: 'My events',
    file: 'File',
  },
};

/**
 * Steht im Namen von Konfliktkopien: „Notiz (Konflikt, Laptop, 2026-12-22).md“. In jeder Sprache
 * gleich, damit auch ältere Versionen von Mycel auf anderen Geräten die Kopien erkennen.
 */
export const CONFLICT_WORD = 'Konflikt';

/** Wörter für das, was im Vault neu entsteht: in der Sprache der Oberfläche. */
export function newVaultWords(): VaultWords {
  return VAULT_WORDS[currentLanguage()];
}

/** Ein Wort in jeder Sprache, in fester Reihenfolge, unabhängig von der Oberfläche. */
export function inEveryLanguage(pick: (words: VaultWords) => string): string[] {
  return LANGUAGES.map((language) => pick(VAULT_WORDS[language]));
}
