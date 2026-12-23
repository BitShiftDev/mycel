import type { de } from './de';
import { DEFAULT_LANGUAGE, type Language } from './language';
import { createTranslator, type KeyOf, type Translate } from './translator';

export type TextKey = KeyOf<typeof de>;

let current: Language = DEFAULT_LANGUAGE;
let translate: Translate<typeof de> | null = null;

/**
 * Lädt die Texte einer Sprache und stellt {@link t} darauf ein. Muss fertig sein, bevor ein Modul
 * lädt, das Texte braucht: Viele legen sie schon beim Laden fest. Jede Sprache ist ein eigener
 * Chunk, damit die App nur eine davon lädt.
 */
export async function loadLanguage(language: Language): Promise<void> {
  // Die Typprüfung stellt sicher, dass `en` dieselben Schlüssel hat; nur die Texte sind andere.
  const texts = (
    language === 'de' ? (await import('./de')).de : (await import('./en')).en
  ) as typeof de;
  translate = createTranslator(language, texts);
  current = language;
}

/** Die Sprache der Oberfläche. */
export function currentLanguage(): Language {
  return current;
}

/**
 * Der Text zu einem Schlüssel in der Sprache der Oberfläche, etwa `t('welcome.open')`. Platzhalter
 * wie `{{name}}` verlangt der Typ als zweites Argument.
 */
export const t: Translate<typeof de> = (key, ...params) => {
  if (!translate) throw new Error(`Text „${key}“ gebraucht, bevor eine Sprache geladen war.`);
  return translate(key, ...params);
};
