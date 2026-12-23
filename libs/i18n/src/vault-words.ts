import { LANGUAGES, type Language } from './language';
import type { Profile } from './profile';
import { currentLanguage, currentProfile } from './texts';

/** Wörter, die Mycel in den Vault schreibt. */
export interface VaultWords {
  /** Name der Notiz mit den Terminen eines Ordners, ohne Endung, und ihre Überschrift. */
  readonly lessonNote: string;
  /** Spalten der Tabelle darin. */
  readonly lessonColumns: Readonly<
    Record<'number' | 'date' | 'topic' | 'script' | 'notes' | 'summary' | 'exercise', string>
  >;
  /** Eigenschaft mit dem Tag der Prüfung, im Profil „Arbeit“ mit der Frist. */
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
 * wechselt. Deshalb sind immer alle Sprachen und Profile da ({@link vaultWords}). Gelesen werden alle,
 * geschrieben wird, was schon im Vault steht, sonst {@link newVaultWords}.
 */
const STUDY_WORDS: Readonly<Record<Language, VaultWords>> = {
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

/** Was im Profil „Arbeit“ anders heißt. Ordner und Notizen heißen in beiden Profilen gleich. */
const WORK_WORDS: Readonly<
  Record<
    Language,
    Pick<VaultWords, 'exam' | 'newNotes'> & {
      readonly lessonColumns: Partial<VaultWords['lessonColumns']>;
    }
  >
> = {
  de: {
    lessonColumns: { script: 'Präsentation', notes: 'Protokoll', exercise: 'Aufgabe' },
    exam: 'frist',
    newNotes: { notes: 'Protokoll', summary: 'Zusammenfassung' },
  },
  en: {
    lessonColumns: { script: 'Presentation', notes: 'Minutes', exercise: 'Task' },
    exam: 'deadline',
    newNotes: { notes: 'Minutes', summary: 'Summary' },
  },
};

/** Die Wörter einer Sprache in einem Profil. */
export function vaultWords(language: Language, profile: Profile): VaultWords {
  const words = STUDY_WORDS[language];
  if (profile === 'study') return words;
  const { lessonColumns, ...changes } = WORK_WORDS[language];
  return { ...words, ...changes, lessonColumns: { ...words.lessonColumns, ...lessonColumns } };
}

/**
 * Steht im Namen von Konfliktkopien: „Notiz (Konflikt, Laptop, 2026-12-22).md“. In jeder Sprache
 * gleich, damit auch ältere Versionen von Mycel auf anderen Geräten die Kopien erkennen.
 */
export const CONFLICT_WORD = 'Konflikt';

/** Wörter für das, was im Vault neu entsteht: in der Sprache der Oberfläche und passend zum Profil. */
export function newVaultWords(): VaultWords {
  return vaultWords(currentLanguage(), currentProfile());
}

/**
 * Name einer Datei oder eines Ordners in jeder Sprache, in fester Reihenfolge, unabhängig von der
 * Oberfläche. Was sich zwischen den Profilen unterscheidet, geht hier nicht.
 */
export function inEveryLanguage(
  pick: (words: Omit<VaultWords, 'lessonColumns' | 'exam' | 'newNotes'>) => string,
): string[] {
  return LANGUAGES.map((language) => pick(STUDY_WORDS[language]));
}
