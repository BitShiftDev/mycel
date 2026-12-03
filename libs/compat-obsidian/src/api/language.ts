/**
 * Sprache der App als ISO-Code, wie `getLanguage()` in `obsidian.d.ts` (Standard `en`). Plugins
 * wählen damit ihre Übersetzungen; maßgeblich ist das `lang` des Hauptdokuments, das für die
 * Oberfläche von Mycel gilt.
 */
export function getLanguage(): string {
  const lang = (globalThis as { document?: Document }).document?.documentElement.lang.trim();
  return lang ? lang : 'en';
}
