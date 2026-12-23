import { LANGUAGES, parseLanguage, type Language } from '@mycel/i18n';

/**
 * Sprachwahl: IPC-Vertrag und reine Hilfen. Die Wahl gehört zum Gerät und steht im Profil der App,
 * nicht im Vault, weil auch Startbildschirm und Systemdialoge sie brauchen.
 */
export const LANGUAGE_CHANNELS = {
  /** Renderer → Main: liefert {@link LanguageState}. */
  status: 'mycel:language:status',
  /** Renderer → Main: {@link LanguageChoice}, gilt ab dem nächsten Start; Antwort {@link LanguageState}. */
  choose: 'mycel:language:choose',
  /** Renderer → Main: beendet Mycel wie ein Klick auf „Beenden“ und startet es danach neu. */
  restart: 'mycel:language:restart',
} as const;

/** Eine feste Sprache oder die des Systems. */
export type LanguageChoice = Language | 'system';

export interface LanguageState {
  readonly choice: LanguageChoice;
  /** Die Sprache nach einem Neustart; weicht sie von der laufenden ab, braucht es einen. */
  readonly next: Language;
}

export function isLanguageChoice(value: unknown): value is LanguageChoice {
  return value === 'system' || LANGUAGES.some((language) => language === value);
}

/**
 * Die erste bevorzugte Sprache des Systems, die es in Mycel gibt; sonst Englisch, weil das die
 * meisten eher lesen als Deutsch.
 */
export function languageOfSystem(preferred: readonly string[]): Language {
  for (const code of preferred) {
    const language = parseLanguage(code);
    if (language) return language;
  }
  return 'en';
}
