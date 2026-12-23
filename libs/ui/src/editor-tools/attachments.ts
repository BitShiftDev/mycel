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
        onError: (name, error) =>
          showError(document, `„${name}“ konnte nicht in den Vault kommen`, error),
        onDetached: (file) =>
          showNotice(
            document,
            `„${file.path}“ liegt im Vault, steht aber nicht in der Notiz, weil sie inzwischen zu ist.`,
            { duration: 8000 },
          ),
      }),
    ),
  );

  /** Beispiel aus der offenen Notiz, damit man sieht, was die Platzhalter ergeben. */
  const preview = (value: string): string => {
    const setting = value || attachmentFolderSetting(config);
    const path = workbench.activeEditor.view?.file?.path ?? '1. Semester/Mathe/Notiz.md';
    return `${attachmentFolder(setting, path) || 'Stamm des Vaults'} (für „${path}“)`;
  };
  disposables.add(
    workbench.settingTabs.add(
      new CorePluginSettingTab(document, config, ATTACHMENTS_CONFIG_ID, 'Anhänge', [
        {
          kind: 'text',
          key: 'folder',
          name: 'Ordner für Anhänge',
          desc:
            'Hierhin kommen Bilder und andere Medien, die du in eine Notiz einfügst oder ' +
            'hineinziehst. „./“ steht für den Ordner der Notiz, „./Bilder“ für einen Ordner ' +
            'darin, „/“ für den Stamm. {1}, {2} … setzen die Ordner ein, in denen die Notiz ' +
            'liegt: images/{1}/{2} trennt nach Semester und Fach.',
          placeholder: './',
          preview,
        },
      ]),
    ),
  );
}
