/** Sprachen, in denen es die Oberfläche gibt, als ISO-Code. */
export const LANGUAGES = ['de', 'en'] as const;

export type Language = (typeof LANGUAGES)[number];

/** Jede Sprache in sich selbst, damit man die eigene auch in einer fremden Oberfläche findet. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  de: 'Deutsch',
  en: 'English',
};

/** Gilt, wenn niemand eine Sprache angibt, etwa in Tests; die Wahl des Nutzers kennt der Main-Prozess. */
export const DEFAULT_LANGUAGE: Language = 'de';

/** Macht aus einer Angabe wie `en`, `EN` oder `en-GB` eine Sprache; `null`, wenn es sie nicht gibt. */
export function parseLanguage(value: string | undefined): Language | null {
  const code = value?.trim().toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === code) ?? null;
}

const ARGUMENT = '--mycel-language=';

/**
 * Die Sprache als Startargument des Renderers. So kennt er sie schon vor der ersten Zeile, ohne auf
 * eine Antwort des Main-Prozesses zu warten, und behält sie beim Neuladen des Fensters.
 */
export function languageArgument(language: Language): string {
  return ARGUMENT + language;
}

/** Gegenstück zu {@link languageArgument}; ohne Angabe {@link DEFAULT_LANGUAGE}. */
export function languageFromArguments(args: readonly string[]): Language {
  const argument = args.find((arg) => arg.startsWith(ARGUMENT));
  return parseLanguage(argument?.slice(ARGUMENT.length)) ?? DEFAULT_LANGUAGE;
}
