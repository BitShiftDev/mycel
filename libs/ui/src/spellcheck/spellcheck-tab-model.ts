import { currentLanguage, t, textComparer } from '@mycel/i18n';
import { MAX_SPELLCHECK_WORD_LENGTH, normalizeSpellWord, type DictionaryStatus } from '@mycel/core';

/** Der Teil von `Intl.DisplayNames`, den die Anzeige braucht; Tests geben eine Attrappe. */
export interface LanguageNames {
  of(code: string): string | undefined;
}

/** Anzeigenamen in der Sprache der Oberfläche: `de-DE` heißt „Deutsch (Deutschland)“. */
export function interfaceLanguageNames(): LanguageNames {
  try {
    return new Intl.DisplayNames([currentLanguage()], { type: 'language' });
  } catch {
    return { of: () => undefined };
  }
}

/** Name einer Sprache; ist sie unbekannt, steht der Code da. */
export function languageLabel(code: string, names: LanguageNames): string {
  try {
    const label = names.of(code);
    return label && label !== code ? label : code;
  } catch {
    return code;
  }
}

/** Ohne Akzente und Groß-/Kleinschreibung, damit „espanol“ auch „español“ findet. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(currentLanguage());
}

/** Sprachen alphabetisch nach ihrem angezeigten Namen. */
export function sortLanguages(codes: readonly string[], names: LanguageNames): string[] {
  const compare = textComparer();
  return [...codes].sort((a, b) => compare(languageLabel(a, names), languageLabel(b, names)));
}

/** Ob die Sprache zur Suche passt: Name oder Code enthält den Begriff. Leer trifft alles. */
export function matchesLanguage(code: string, query: string, names: LanguageNames): boolean {
  const needle = fold(query.trim());
  if (needle === '') return true;
  return fold(languageLabel(code, names)).includes(needle) || fold(code).includes(needle);
}

/** Zustand eines Wörterbuchs in Klartext. */
export function describeDictionary(status: DictionaryStatus | undefined): string {
  switch (status) {
    case 'ready':
      return t('spellcheck.ready');
    case 'failed':
      return t('spellcheck.downloadFailed');
    default:
      return t('spellcheck.loading');
  }
}

/** Der Satz zum Download, der an der Sprachwahl stehen muss: Mycel verrät nichts still. */
export const DICTIONARY_DOWNLOAD_NOTICE = t('spellcheck.downloadNotice');

export const MIN_LANGUAGE_MESSAGE = t('spellcheck.keepOne');

export type LanguageChange = { readonly languages: string[] } | { readonly error: string };

/**
 * Die Sprachliste nach dem Ein- oder Ausschalten von `code`: Neue stehen hinten, die übrigen
 * behalten ihre Reihenfolge. Die letzte aktive Sprache lässt sich nicht ausschalten, weil Chromium
 * bei einer leeren Liste still auf Englisch fällt.
 */
export function changeLanguages(
  active: readonly string[],
  code: string,
  on: boolean,
): LanguageChange {
  if (on) return { languages: active.includes(code) ? [...active] : [...active, code] };
  const languages = active.filter((language) => language !== code);
  return languages.length === 0 ? { error: MIN_LANGUAGE_MESSAGE } : { languages };
}

export type WordCheck = { readonly word: string } | { readonly error: string };

/** Prüft die Eingabe für das eigene Wörterbuch und nennt bei Fehlern den Grund. */
export function checkWord(input: string): WordCheck {
  const word = normalizeSpellWord(input);
  if (word !== null) return { word };
  const trimmed = input.trim();
  if (trimmed === '') return { error: t('spellcheck.enterWord') };
  if (trimmed.length > MAX_SPELLCHECK_WORD_LENGTH) {
    return { error: t('spellcheck.wordTooLong', { max: MAX_SPELLCHECK_WORD_LENGTH }) };
  }
  return { error: t('spellcheck.wordHasSpace') };
}

/** „Deutsch (Deutschland), Englisch (USA)“ für die Zeile der aktiven Sprachen. */
export function describeActiveLanguages(
  languages: readonly string[],
  names: LanguageNames,
): string {
  return languages.length === 0
    ? t('spellcheck.none')
    : languages.map((language) => languageLabel(language, names)).join(', ');
}
