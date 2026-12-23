import { t } from '@mycel/i18n';
import { SettingsModal } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/** ID wie beim gleichnamigen Befehl, den Plugins per `executeCommandById` aufrufen. */
export const OPEN_SETTINGS_COMMAND = 'app:open-settings';

/**
 * Einstellungsdialog als internes Plugin: zeigt die Tabs aus `workbench.settingTabs`, also die
 * eigenen der App und die von Community-Plugins (Bauplan 6.2, Stufe 1: `PluginSettingTab`).
 * Öffnet mit Strg+, (⌘, unter macOS) und über die Befehlspalette.
 *
 * Der Dialog ist reines DOM aus API v2, weil Plugins den Inhalt ihrer Tabs selbst füllen
 * (Bauplan 4.1, Regel 3).
 */
export const settingsPlugin: CorePlugin = {
  id: 'settings',
  load({ workbench, disposables }) {
    const modal = new SettingsModal(workbench);
    disposables.add(() => modal.close());
    disposables.add(workbench.provideSettingsDialog(modal));
    disposables.add(
      workbench.commands.register({
        id: OPEN_SETTINGS_COMMAND,
        name: t('commands.openSettings'),
        icon: 'settings',
        hotkeys: [{ modifiers: ['Mod'], key: ',' }],
        run: () => modal.open(),
      }),
    );
  },
};
