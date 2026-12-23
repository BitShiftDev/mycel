import { t } from '@mycel/i18n';
import {
  adjacentDailyNote,
  createDailyNote,
  dailyNoteDate,
  dailyNoteSettingsFromJson,
  DEFAULT_DAILY_NOTE_FORMAT,
  getDailyNote,
  Keymap,
  MarkdownView,
  type DailyNoteSettings,
  type Vault,
  type Workspace,
} from '@mycel/api-v2';
import moment from 'moment';
import type { CorePlugin } from '../session/core-plugin';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';
import { addRibbonAction } from '../workspace/ribbon-action';

/** ID wie beim Kern-Plugin; zugleich Name der Einstellungsdatei `daily-notes.json`. */
export const DAILY_NOTES_ID = 'daily-notes';
/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const OPEN_TODAY_COMMAND = 'daily-notes';
export const PREVIOUS_DAILY_NOTE_COMMAND = 'daily-notes:goto-prev';
export const NEXT_DAILY_NOTE_COMMAND = 'daily-notes:goto-next';

type OpenMode = ReturnType<typeof Keymap.isModEvent>;

/** Tab mit der Datei oder `null`; damit öffnet ein zweiter Aufruf keinen zweiten Tab. */
function leafShowing(workspace: Workspace, path: string) {
  return (
    workspace
      .getLeavesOfType('markdown')
      .find((leaf) => leaf.view instanceof MarkdownView && leaf.view.file?.path === path) ?? null
  );
}

/** Öffnet die tägliche Notiz eines Tages und legt sie bei Bedarf an. */
async function openDailyNote(
  vault: Vault,
  workspace: Workspace,
  settings: DailyNoteSettings,
  date: moment.Moment,
  mode: OpenMode = false,
): Promise<void> {
  const file =
    getDailyNote(vault, settings, date) ?? (await createDailyNote(vault, settings, date));
  const existing = mode === false ? leafShowing(workspace, file.path) : null;
  if (existing) workspace.setActiveLeaf(existing);
  else await workspace.showFile(file.path, mode);
}

/**
 * Tägliche Notizen als internes Plugin (Bauplan 5, P4): heutige Notiz öffnen oder aus der Vorlage
 * anlegen, zur vorherigen und nächsten springen, auf Wunsch beim Öffnen des Vaults. Die
 * Einstellungen stehen in `daily-notes.json` wie beim Kern-Plugin, damit Plugins wie Calendar
 * oder Periodic Notes sie über `app.internalPlugins` finden.
 */
export const dailyNotesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  /** Gesetzt in `load`, gerufen in `onLayoutReady`, wenn es den Workspace gibt. */
  let openOnStart: (() => Promise<void>) | null = null;

  return {
    id: DAILY_NOTES_ID,
    load({ workbench, vault, disposables }) {
      workspace = null;
      const { config } = workbench;
      const settings = () => dailyNoteSettingsFromJson(config.pluginOptions(DAILY_NOTES_ID));
      const report = (error: unknown) => console.error('Tägliche Notizen:', error);

      const openToday = (mode: OpenMode = false) => {
        if (!workspace) return Promise.resolve();
        return openDailyNote(vault, workspace, settings(), moment(), mode).catch(report);
      };
      /** Tag der Notiz im aktiven Tab, wenn sie eine tägliche Notiz ist. */
      const activeDay = () => {
        const path = workspace?.getActiveFile();
        return path ? dailyNoteDate(settings(), path) : null;
      };
      const goto = (direction: 1 | -1) => {
        const day = activeDay();
        if (!workspace || !day) return;
        const paths = vault.markdownFiles().map((file) => file.path);
        const path = adjacentDailyNote(settings(), paths, day, direction);
        if (path) void workspace.showFile(path).catch(report);
      };

      disposables.add(
        workbench.commands.register({
          id: OPEN_TODAY_COMMAND,
          name: t('commands.openDailyNote'),
          icon: 'calendar',
          isEnabled: () => workspace !== null,
          run: () => void openToday(),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: PREVIOUS_DAILY_NOTE_COMMAND,
          name: t('commands.previousDailyNote'),
          isEnabled: () => activeDay() !== null,
          run: () => goto(-1),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: NEXT_DAILY_NOTE_COMMAND,
          name: t('commands.nextDailyNote'),
          isEnabled: () => activeDay() !== null,
          run: () => goto(1),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'calendar',
          label: t('commands.openDailyNote'),
          commandId: OPEN_TODAY_COMMAND,
          // In der neuen Oberfläche steht „Heute“ schon oben in der Navigation.
          className: 'mycel-ribbon-today',
          run: (event) => void openToday(Keymap.isModEvent(event)),
        }),
      );
      disposables.add(
        workbench.settingTabs.add(
          new CorePluginSettingTab(
            workbench.document,
            config,
            DAILY_NOTES_ID,
            t('dailyNotes.title'),
            [
              {
                kind: 'text',
                key: 'format',
                name: t('dailyNotes.dateFormat'),
                desc: t('dailyNotes.dateFormatHint'),
                placeholder: DEFAULT_DAILY_NOTE_FORMAT,
                preview: (value) => moment().format(value || DEFAULT_DAILY_NOTE_FORMAT),
              },
              {
                kind: 'text',
                key: 'folder',
                name: t('dailyNotes.folder'),
                desc: t('dailyNotes.folderHint'),
                placeholder: t('dailyNotes.folderExample'),
              },
              {
                kind: 'text',
                key: 'template',
                name: t('dailyNotes.template'),
                desc: t('dailyNotes.templateHint'),
                placeholder: t('dailyNotes.templateExample'),
              },
              {
                kind: 'toggle',
                key: 'autorun',
                name: t('dailyNotes.openOnStart'),
                desc: t('dailyNotes.openOnStartHint'),
              },
            ],
          ),
        ),
      );
      disposables.add(() => {
        workspace = null;
        openOnStart = null;
      });
      openOnStart = () => (settings().autorun ? openToday() : Promise.resolve());
    },
    async onLayoutReady(current) {
      workspace = current;
      await openOnStart?.();
      openOnStart = null;
    },
  };
})();
