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
export {
  DEFAULT_PROFILE,
  DEFAULT_PROFILE_ID,
  parseProfileId,
  PROFILE_TEMPLATE_IDS,
  PROFILE_TEMPLATES,
  PROFILES,
  type Profile,
  type ProfileFeatures,
  type ProfileTemplateId,
} from './profile';
export { hasOwnTerms, ownTerms, profileTerms, type ProfileTerms, type Term } from './profile-terms';
export type { VaultWords } from './profile-words';
export {
  currentLanguage,
  currentProfile,
  knownProfiles,
  loadLanguage,
  t,
  useProfile,
  type TextKey,
} from './texts';
export { loadProfileEditorTexts, type TranslateProfileEditor } from './profile-editor-texts';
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
  propertyName,
  vaultWords,
} from './vault-words';
