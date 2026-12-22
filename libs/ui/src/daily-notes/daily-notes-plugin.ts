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
  else await workspace.openFile(file.path, mode);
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
        if (path) void workspace.openFile(path).catch(report);
      };

      disposables.add(
        workbench.commands.register({
          id: OPEN_TODAY_COMMAND,
          name: 'Heutige Notiz öffnen',
          icon: 'calendar',
          isEnabled: () => workspace !== null,
          run: () => void openToday(),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: PREVIOUS_DAILY_NOTE_COMMAND,
          name: 'Vorherige tägliche Notiz öffnen',
          isEnabled: () => activeDay() !== null,
          run: () => goto(-1),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: NEXT_DAILY_NOTE_COMMAND,
          name: 'Nächste tägliche Notiz öffnen',
          isEnabled: () => activeDay() !== null,
          run: () => goto(1),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'calendar',
          label: 'Heutige Notiz öffnen',
          commandId: OPEN_TODAY_COMMAND,
          // In der neuen Oberfläche steht „Heute“ schon oben in der Navigation.
          className: 'mycel-ribbon-today',
          run: (event) => void openToday(Keymap.isModEvent(event)),
        }),
      );
      disposables.add(
        workbench.settingTabs.add(
          new CorePluginSettingTab(workbench.document, config, DAILY_NOTES_ID, 'Tägliche Notizen', [
            {
              kind: 'text',
              key: 'format',
              name: 'Datumsformat',
              desc: 'Dateiname der täglichen Notiz im Format von Moment.js; „/“ legt Unterordner an.',
              placeholder: DEFAULT_DAILY_NOTE_FORMAT,
              preview: (value) => moment().format(value || DEFAULT_DAILY_NOTE_FORMAT),
            },
            {
              kind: 'text',
              key: 'folder',
              name: 'Ordner für neue Notizen',
              desc: 'Leer lassen für den obersten Ordner des Vaults.',
              placeholder: 'z. B. Journal',
            },
            {
              kind: 'text',
              key: 'template',
              name: 'Vorlage',
              desc: 'Pfad der Vorlage für neue tägliche Notizen, mit oder ohne „.md“.',
              placeholder: 'z. B. Vorlagen/Tag',
            },
            {
              kind: 'toggle',
              key: 'autorun',
              name: 'Beim Start öffnen',
              desc: 'Öffnet beim Öffnen des Vaults die heutige Notiz.',
            },
          ]),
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
