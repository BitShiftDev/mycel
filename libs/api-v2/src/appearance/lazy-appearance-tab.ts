import { t } from '@mycel/i18n';
import type { MascotSetting } from '../mascot/mascot';
import { LazySettingTab } from '../settings/lazy-setting-tab';
import type { SettingTabContribution } from '../workbench/workbench';
import type { Appearance } from './appearance';
import type { LanguageControl } from './language-row';
import type { ProfileControl } from './profile-row';

export const APPEARANCE_TAB_ID = 'appearance';

/** Was der Tab außer der Darstellung zeigt; was fehlt, hat darin keine Zeile. */
export interface AppearanceTabOptions {
  /** Öffnet die Vorschauseite der Farbrollen. */
  readonly showColorRoles?: () => void;
  readonly mascot?: MascotSetting;
  /** Bietet an, das Löschen eines Farbthemes zurückzunehmen. */
  readonly offerUndo?: (message: string, undo: () => Promise<void>) => void;
  /** Sprachwahl; fehlt etwa im Browser. */
  readonly language?: LanguageControl | null;
  readonly profile?: ProfileControl;
}

/** Tab „Darstellung“ im Einstellungsdialog; der Inhalt lädt beim ersten Öffnen. */
export function appearanceSettingTab(
  document: Document,
  appearance: Appearance,
  options: AppearanceTabOptions = {},
): SettingTabContribution {
  return new LazySettingTab(document, {
    id: APPEARANCE_TAB_ID,
    name: t('appearance.title'),
    className: 'mycel-appearance-settings',
    load: async (containerEl) => {
      const [{ AppearanceSettingTab }, { LanguageRow }, { ProfileRow }] = await Promise.all([
        import('./appearance-tab'),
        import('./language-row'),
        import('./profile-row'),
      ]);
      return new AppearanceSettingTab(
        containerEl,
        appearance,
        options.showColorRoles,
        options.mascot,
        options.offerUndo,
        options.language ? new LanguageRow(options.language) : null,
        options.profile ? new ProfileRow(options.profile) : null,
      );
    },
  });
}
