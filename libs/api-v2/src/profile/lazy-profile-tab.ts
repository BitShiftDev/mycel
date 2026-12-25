import { loadProfileEditorTexts, t, type TranslateProfileEditor } from '@mycel/i18n';
import { LazySettingTab } from '../settings/lazy-setting-tab';
import type { SettingTabContribution } from '../workbench/workbench';
import type { ProfileControl } from './profile-tab';

export const PROFILE_TAB_ID = 'profile';

/** Tab „Profil“ im Einstellungsdialog; der Inhalt lädt beim ersten Öffnen. */
export function profileSettingTab(
  document: Document,
  loadControl: (texts: TranslateProfileEditor) => Promise<ProfileControl>,
): SettingTabContribution {
  return new LazySettingTab(document, {
    id: PROFILE_TAB_ID,
    name: t('profile.title'),
    className: 'mycel-profile-settings',
    load: async (containerEl) => {
      const [{ ProfileSettingTab }, texts] = await Promise.all([
        import('./profile-tab'),
        loadProfileEditorTexts(),
      ]);
      return new ProfileSettingTab(containerEl, await loadControl(texts), texts);
    },
  });
}
