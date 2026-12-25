import type { profileEditor } from './de/profile-editor';
import { currentLanguage } from './texts';
import { createTranslator, type Translate } from './translator';

/** Dieselben Schlüssel wie die deutsche Vorlage. Fehlt einer, scheitert die Typprüfung. */
export type ProfileEditorTexts = { readonly [Key in keyof typeof profileEditor]: string };

/** Wie `t()`, aber für die Texte des Tabs „Profil“, etwa `texts('profileEditor.new')`. */
export type TranslateProfileEditor = Translate<{ readonly profileEditor: typeof profileEditor }>;

/**
 * Die Texte des Tabs „Profil“ in der Sprache der Oberfläche. Sie laden erst mit ihm und stehen
 * deshalb nicht bei den übrigen: Beim Start braucht sie niemand.
 */
export async function loadProfileEditorTexts(): Promise<TranslateProfileEditor> {
  const language = currentLanguage();
  // Die Typprüfung stellt sicher, dass `en` dieselben Schlüssel hat; nur die Texte sind andere.
  const texts = (
    language === 'de' ? await import('./de/profile-editor') : await import('./en/profile-editor')
  ).profileEditor as typeof profileEditor;
  return createTranslator(language, { profileEditor: texts });
}
