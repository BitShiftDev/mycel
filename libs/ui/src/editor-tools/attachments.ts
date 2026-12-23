import { t } from '@mycel/i18n';
import { showNotice } from '@mycel/api-v2';
import {
  attachmentFolder,
  attachmentFolderSetting,
  attachmentPaste,
  ATTACHMENTS_CONFIG_ID,
} from '@mycel/api-v2/editor-tools';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';
import type { CorePluginContext } from '../session/core-plugin';
import { showError } from '../workspace/offer-undo';

/** Bilder einfügen und hineinziehen, dazu der Einstellungs-Tab „Anhänge“ mit dem Ordner. */
export function installAttachments(context: CorePluginContext): void {
  const { workbench, vault, metadataCache, disposables } = context;
  const { config, document } = workbench;
  disposables.add(
    workbench.editorExtensions.register((view) =>
      attachmentPaste(view, {
        vault,
        metadataCache,
        folder: () => attachmentFolderSetting(config),
        onError: (name, error) => showError(document, t('attachments.addFailed', { name }), error),
        onDetached: (file) =>
          showNotice(document, t('attachments.noteClosed', { path: file.path }), {
            duration: 8000,
          }),
      }),
    ),
  );

  /** Beispiel aus der offenen Notiz, damit man sieht, was die Platzhalter ergeben. */
  const preview = (value: string): string => {
    const setting = value || attachmentFolderSetting(config);
    const path = workbench.activeEditor.view?.file?.path ?? '1. Semester/Mathe/Notiz.md';
    return t('attachments.preview', {
      folder: attachmentFolder(setting, path) || t('attachments.vaultRoot'),
      path,
    });
  };
  disposables.add(
    workbench.settingTabs.add(
      new CorePluginSettingTab(document, config, ATTACHMENTS_CONFIG_ID, t('attachments.title'), [
        {
          kind: 'text',
          key: 'folder',
          name: t('attachments.folder'),
          desc: t('attachments.folderHint'),
          placeholder: './',
          preview,
        },
      ]),
    ),
  );
}
