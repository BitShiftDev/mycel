import { currentProfile, t } from '@mycel/i18n';
import {
  DEFAULT_TEMPLATE_DATE_FORMAT,
  DEFAULT_TEMPLATE_TIME_FORMAT,
  expandTemplate,
  insertionContext,
  insertTemplate,
  MarkdownView,
  templatesSettingsFromJson,
  type Workspace,
} from '@mycel/api-v2';
import { VaultFolder } from '@mycel/core';
import moment from 'moment';
import type { CorePlugin } from '../session/core-plugin';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';
import { TEMPLATES_ID } from './templates-id';

export { TEMPLATES_ID } from './templates-id';

/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const INSERT_TEMPLATE_COMMAND = 'templates:insert-template';
/** Legt eine Notiz aus einer Vorlage an; den Befehl gibt es nur in Mycel. */
export const NEW_FROM_TEMPLATE_COMMAND = 'mycel-templates:new-note';
export const INSERT_DATE_COMMAND = 'templates:insert-current-date';
export const INSERT_TIME_COMMAND = 'templates:insert-current-time';

const picker = () => import('./template-picker');

/**
 * Vorlagen als internes Plugin (Bauplan 5, P4): eine Notiz aus dem Vorlagenordner an der
 * Cursorposition einfügen, mit `{{title}}`, `{{date}}` und `{{time}}`; Eigenschaften der Vorlage
 * kommen in die Frontmatter der Notiz. Dazu Befehle für Datum und Uhrzeit und für eine neue Notiz
 * aus einer Vorlage; je nach Profil bringt Mycel eigene Vorlagen mit. Die Einstellungen stehen
 * in `templates.json` wie beim Kern-Plugin. Auswahl und Vorlagen laden erst bei Bedarf.
 */
export const templatesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  /** Aktiver Editor mit Datei, nicht in der Leseansicht. */
  const activeEditor = (): MarkdownView | null => {
    const view = workspace?.activeLeaf?.view;
    return view instanceof MarkdownView && view.file && view.getMode() === 'source' ? view : null;
  };

  return {
    id: TEMPLATES_ID,
    load({ workbench, vault, disposables }) {
      workspace = null;
      const { config } = workbench;
      const settings = () => templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));
      const host = { workbench, vault };
      /** Nicht jedes Profil bringt Vorlagen mit; sonst braucht es einen Ordner mit eigenen. */
      const hasTemplates = () =>
        currentProfile().features.noteTemplates || settings().folder !== '';
      const newFromTemplate = (folder: VaultFolder | null) => {
        const current = workspace;
        if (!current) return;
        const active = current.getActiveFile();
        const fallback =
          (active ? vault.getFile(active)?.parent : null) ??
          vault.getFolder(current.getActiveFolder() ?? '/') ??
          vault.root;
        void picker().then((each) =>
          each.pickTemplateForNewNote(host, current, { folder, fallback }),
        );
      };
      /** Fügt `{{date}}` oder `{{time}}` jetzt ein, wie ein Text ohne Eigenschaften. */
      const insertNow = (variable: '{{date}}' | '{{time}}') => {
        const view = activeEditor();
        if (!view) return;
        const body = expandTemplate(
          variable,
          insertionContext(settings(), view.file?.basename ?? ''),
        );
        insertTemplate(view, { properties: null, body });
      };

      disposables.add(
        workbench.commands.register({
          id: INSERT_TEMPLATE_COMMAND,
          name: t('commands.insertTemplate'),
          icon: 'file-text',
          isEnabled: () => activeEditor() !== null,
          run: () => {
            const view = activeEditor();
            if (view) void picker().then((each) => each.pickTemplateToInsert(host, view));
          },
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: NEW_FROM_TEMPLATE_COMMAND,
          name: t('commands.newFromTemplate'),
          icon: 'layout-template',
          isEnabled: () => workspace !== null && hasTemplates(),
          run: () => newFromTemplate(null),
        }),
      );
      disposables.add(
        workbench.fileMenus.add((menu, { entry }) => {
          if (!(entry instanceof VaultFolder) || !hasTemplates()) return;
          menu.addItem({
            title: t('commands.newFromTemplate'),
            icon: 'layout-template',
            onClick: () => newFromTemplate(entry),
          });
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: INSERT_DATE_COMMAND,
          name: t('commands.insertDate'),
          icon: 'calendar-days',
          isEnabled: () => activeEditor() !== null,
          run: () => insertNow('{{date}}'),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: INSERT_TIME_COMMAND,
          name: t('commands.insertTime'),
          icon: 'clock',
          isEnabled: () => activeEditor() !== null,
          run: () => insertNow('{{time}}'),
        }),
      );
      const tab = new CorePluginSettingTab(
        workbench.document,
        config,
        TEMPLATES_ID,
        t('templates.title'),
        [
          {
            kind: 'text',
            key: 'folder',
            name: t('templates.folder'),
            desc: t('templates.folderHint'),
            placeholder: t('templates.folderExample'),
          },
          {
            kind: 'text',
            key: 'dateFormat',
            name: t('dailyNotes.dateFormat'),
            desc: t('templates.formatHint', { placeholder: '{{date}}' }),
            placeholder: DEFAULT_TEMPLATE_DATE_FORMAT,
            preview: (value) => moment().format(value || DEFAULT_TEMPLATE_DATE_FORMAT),
          },
          {
            kind: 'text',
            key: 'timeFormat',
            name: t('templates.timeFormat'),
            desc: t('templates.formatHint', { placeholder: '{{time}}' }),
            placeholder: DEFAULT_TEMPLATE_TIME_FORMAT,
            preview: (value) => moment().format(value || DEFAULT_TEMPLATE_TIME_FORMAT),
          },
          ...(currentProfile().features.noteTemplates
            ? [
                {
                  kind: 'button',
                  name: t('templates.copy'),
                  desc: t('templates.copyHint'),
                  label: t('templates.copyButton'),
                  run: async () => {
                    if (!workspace) return;
                    await (await picker()).copyTemplates(host, workspace);
                    // Der Ordner darüber kann gerade erst gesetzt worden sein.
                    if (tab.containerEl.isConnected) await tab.display();
                  },
                } as const,
              ]
            : []),
        ],
      );
      disposables.add(workbench.settingTabs.add(tab));
      disposables.add(() => (workspace = null));
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();
