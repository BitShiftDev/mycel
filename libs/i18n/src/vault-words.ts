import { LANGUAGES, type Language } from './language';
import type { Profile } from './profile';
import { STUDY_WORDS, type VaultWords } from './profile-words';
import { currentLanguage, currentProfile } from './texts';

/** Die Wörter einer Sprache in einem Profil. */
export function vaultWords(language: Language, profile: Profile): VaultWords {
  return profile.words[language];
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
