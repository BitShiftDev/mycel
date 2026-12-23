/** @mycel/i18n: Texte der Oberfläche in allen Sprachen, dazu Formate für Zahlen und Daten. */
export {
  DEFAULT_LANGUAGE,
  languageArgument,
  languageFromArguments,
  LANGUAGES,
  parseLanguage,
  type Language,
} from './language';
export { currentLanguage, loadLanguage, t, type TextKey } from './texts';
export { formatDate, formatNumber, formatRelativeTime, textComparer } from './format';
