import { LANGUAGES, type Language } from './language';
import type { Profile } from './profile';
import type { ProfileTerms } from './profile-terms';
import { STUDY_WORDS, type VaultWords } from './profile-words';
import { currentLanguage, currentProfile } from './texts';

/** Die Wörter einer Sprache in einem Profil; eigene Begriffe sind in jeder Sprache gleich. */
export function vaultWords(language: Language, { words, terms }: Profile): VaultWords {
  return terms ? withTerms(words[language], terms) : words[language];
}

function withTerms(words: VaultWords, terms: Partial<ProfileTerms>): VaultWords {
  const { lessonColumns, newNotes } = words;
  return {
    ...words,
    lessonColumns: {
      ...lessonColumns,
      script: terms.script ?? lessonColumns.script,
      notes: terms.notes ?? lessonColumns.notes,
      summary: terms.summary ?? lessonColumns.summary,
      exercise: terms.exercise ?? lessonColumns.exercise,
    },
    exam: propertyName(terms.deadline?.[0] ?? '') || words.exam,
    newNotes: {
      notes: terms.notes ?? newNotes.notes,
      summary: terms.summary ?? newNotes.summary,
    },
  };
}

/**
 * Ein Begriff als Name einer Eigenschaft: „Letzte Abnahme“ wird zu `letzte-abnahme`. Leer, wenn er
 * weder Buchstaben noch Ziffern hat.
 */
export function propertyName(term: string): string {
  return term
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, '-')
    .replace(/^-+|-+$/g, '');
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
