import { t } from '@mycel/i18n';
import type { Vault } from '@mycel/core';
import { LazySettingTab } from '../settings/lazy-setting-tab';
import type { SettingTabContribution } from '../workbench/workbench';
import type { FileVisibility } from './file-visibility';
import type { HeadingRenameSettings } from './heading-rename';

export const FILE_VISIBILITY_TAB_ID = 'file-explorer';

/** Tab „Dateibaum“ im Einstellungsdialog; der Inhalt lädt beim ersten Öffnen. */
export function fileVisibilitySettingTab(
  document: Document,
  visibility: FileVisibility,
  vault: Vault,
  headings?: HeadingRenameSettings,
): SettingTabContribution {
  return new LazySettingTab(document, {
    id: FILE_VISIBILITY_TAB_ID,
    name: t('fileTree.title'),
    className: 'mycel-file-explorer-settings',
    load: async (containerEl) => {
      const { FileVisibilitySettingTab } = await import('./file-visibility-tab');
      return new FileVisibilitySettingTab(containerEl, visibility, vault, headings);
    },
  });
}
