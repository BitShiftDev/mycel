/** @mycel/i18n: Texte der Oberfläche in allen Sprachen, dazu Formate für Zahlen und Daten. */
export {
  DEFAULT_LANGUAGE,
  LANGUAGE_NAMES,
  languageArgument,
  languageFromArguments,
  LANGUAGES,
  parseLanguage,
  type Language,
} from './language';
export { DEFAULT_PROFILE, parseProfile, PROFILES, type Profile } from './profile';
export {
  currentLanguage,
  currentProfile,
  loadLanguage,
  t,
  useProfile,
  type TextKey,
} from './texts';
export {
  loadWorkTemplates,
  type WorkTemplate,
  type WorkTemplateId,
  type WorkTemplates,
} from './work-templates';
export {
  formatDate,
  formatDateRange,
  formatNumber,
  formatRelativeTime,
  formatTime,
  formatTimeRange,
  textComparer,
} from './format';
export {
  CONFLICT_WORD,
  inEveryLanguage,
  newVaultWords,
  vaultWords,
  type VaultWords,
} from './vault-words';
