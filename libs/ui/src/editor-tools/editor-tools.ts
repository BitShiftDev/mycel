import { t } from '@mycel/i18n';
import { LazySettingTab, type Workspace } from '@mycel/api-v2';
import { searchPanel } from '@mycel/api-v2/editor-tools';
import { TaskSettingTab } from '../folder-page/task-setting-tab';
import type { CorePluginContext } from '../session/core-plugin';
import { installAttachments } from './attachments';
import { registerFormatCommands } from './format-commands';
import { LinkSuggest } from './link-suggest';
import { PersonSuggest } from './person-suggest';
import { TagSuggest } from './tag-suggest';
import { installFormatToolbar } from './toolbar-items';
import { ToolbarSettingsStore } from './toolbar-settings';

/** Meldet alle Werkzeuge an; `editor-tools-plugin.ts` lädt dieses Modul nach dem Start. */
export function installEditorTools(context: CorePluginContext, workspace: Workspace): void {
  const { workbench, disposables } = context;
  registerFormatCommands(context, workspace);
  // Vor der Suchleiste, damit die beim Öffnen darunter erscheint.
  const toolbar = new ToolbarSettingsStore(storageOf(workbench.document));
  installFormatToolbar(context, workspace, toolbar);
  disposables.add(
    workbench.settingTabs.add(
      new LazySettingTab(workbench.document, {
        id: 'format-toolbar',
        name: t('toolbarSettings.title'),
        className: 'mycel-toolbar-settings',
        load: async (containerEl) => {
          const { ToolbarSettingView } = await import('./toolbar-setting-view');
          return new ToolbarSettingView(containerEl, workbench, toolbar);
        },
      }),
    ),
  );
  disposables.add(workbench.editorExtensions.register(searchPanel(workbench.icons)));
  disposables.add(workbench.editorSuggests.register(new LinkSuggest(context)));
  disposables.add(workbench.editorSuggests.register(new TagSuggest(context)));
  disposables.add(workbench.editorSuggests.register(new PersonSuggest(context)));
  installAttachments(context);
  // Hat mit dem Editor nichts zu tun, soll aber ebenfalls erst nach dem Start laden.
  disposables.add(
    workbench.settingTabs.add(new TaskSettingTab(workbench.document, workbench.config)),
  );
}

/** `localStorage` des Fensters; `null`, wo es gesperrt ist. */
function storageOf(document: Document): Storage | null {
  try {
    return document.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
