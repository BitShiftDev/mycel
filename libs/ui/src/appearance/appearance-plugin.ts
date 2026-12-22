import { AppearanceSettingTab, MascotSetting, showNotice } from '@mycel/api-v2';
import { offerNewDesign } from './design-offer';
import { SHOW_COLOR_ROLES_COMMAND } from '../color-roles/color-roles-ids';
import type { NoticeHandle, Workbench } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const TOGGLE_THEME_COMMAND = 'theme:toggle-light-dark';
export const USE_DARK_COMMAND = 'theme:use-dark';
export const USE_LIGHT_COMMAND = 'theme:use-light';
export const TOGGLE_DESIGN_COMMAND = 'mycel:toggle-design';

/** So lange wie bei gelöschten Dateien (`offerUndo`). */
const UNDO_DURATION_MS = 12_000;

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Darstellung konnte nicht gespeichert werden:', error),
  );
}

/** Gesetzt in `load`; das Angebot kommt erst, wenn die Oberfläche steht. */
let current: Workbench | null = null;
let offer: NoticeHandle | null = null;

/**
 * Darstellung als internes Plugin (Bauplan 5, P3): Tab „Darstellung“ in den Einstellungen und
 * Befehle für hell und dunkel sowie die neue und die klassische Oberfläche, dazu das einmalige
 * Angebot der neuen Oberfläche. Die Arbeit macht `workbench.appearance`; `VaultSession` startet sie
 * vor dem ersten Rendern.
 */
export const appearancePlugin: CorePlugin = {
  id: 'appearance',
  load({ workbench, disposables }) {
    const { appearance } = workbench;
    current = workbench;
    disposables.add(() => {
      offer?.hide();
      offer = null;
      current = null;
    });
    // Wer anderswo wählt (Einstellungen, Befehl), hat die Frage beantwortet.
    disposables.add(
      appearance.onCssChange(() => {
        if (appearance.config.designDecided) offer?.hide();
      }),
    );
    disposables.add(
      workbench.settingTabs.add(
        new AppearanceSettingTab(
          workbench.document,
          appearance,
          () => {
            // Der Dialog sperrt die Arbeitsfläche, die Vorschau öffnet dahinter.
            workbench.settingsDialog?.close();
            workbench.commands.execute(SHOW_COLOR_ROLES_COMMAND);
          },
          new MascotSetting(
            workbench.document,
            workbench.document.defaultView?.localStorage ?? null,
          ),
          (message, undo) =>
            showNotice(workbench.document, message, {
              duration: UNDO_DURATION_MS,
              action: { label: 'Rückgängig', run: () => report(undo()) },
            }),
        ),
      ),
    );
    disposables.add(
      workbench.commands.register({
        id: TOGGLE_THEME_COMMAND,
        name: 'Zwischen hellem und dunklem Farbschema wechseln',
        icon: 'palette',
        run: () => report(appearance.setMode(appearance.isDark ? 'light' : 'dark')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: USE_DARK_COMMAND,
        name: 'Dunkles Farbschema verwenden',
        run: () => report(appearance.setMode('dark')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: USE_LIGHT_COMMAND,
        name: 'Helles Farbschema verwenden',
        run: () => report(appearance.setMode('light')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: TOGGLE_DESIGN_COMMAND,
        name: 'Zwischen neuer und klassischer Oberfläche wechseln',
        icon: 'paintbrush',
        run: () =>
          report(
            appearance.setDesign(appearance.settings.design === 'mycel' ? 'classic' : 'mycel'),
          ),
      }),
    );
  },
  onLayoutReady() {
    if (current) offer = offerNewDesign(current);
  },
};
