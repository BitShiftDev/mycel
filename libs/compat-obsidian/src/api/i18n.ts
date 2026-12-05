import i18next, { type i18n } from 'i18next';
import { getLanguage } from './language';

let instance: i18n | null = null;

/**
 * Das globale `i18next`, das Obsidian bereitstellt und Plugins ohne eigenes Exemplar nutzen
 * (Bauplan 6.3 und 8): eingestellt auf die Sprache der App, ohne eigene Texte. Plugins leiten mit
 * `createInstance()` ihre Übersetzungen davon ab.
 */
export function globalI18n(): i18n {
  if (!instance) {
    instance = i18next.createInstance();
    void instance.init({ lng: getLanguage(), fallbackLng: 'en', resources: {}, initAsync: false });
  }
  return instance;
}
