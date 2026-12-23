import { t } from '@mycel/i18n';
import { createNewTabContent, type NewTabCommand, type Workspace } from '@mycel/api-v2';
import { COMMAND_PALETTE_COMMAND } from '../command-palette/command-palette-plugin';
import type { CorePlugin } from '../session/core-plugin';
import { SWITCHER_COMMAND } from '../switcher/switcher-plugin';
import { showError } from '../workspace/offer-undo';

/** Einstiege im leeren Tab nach „Neue Notiz“, in dieser Reihenfolge. */
const NEW_TAB_ACTIONS: readonly NewTabCommand[] = [
  { commandId: SWITCHER_COMMAND, label: t('tabs.searchFiles') },
  { commandId: COMMAND_PALETTE_COMMAND, label: t('tabs.searchCommands') },
];

/**
 * Leere Tabs mit Myko und den Wegen weiter (Bauplan 1, Grundsatz 5): Dort stand nur „Keine Datei
 * geöffnet.“, und wer die Kürzel nicht kannte, kam nur über den Dateibaum weiter. Den Inhalt
 * zeichnet `createNewTabContent` aus API v2; der Workspace kommt erst mit `onLayoutReady`.
 */
export const newTabPlugin: CorePlugin = (() => {
  let attach: ((workspace: Workspace) => void) | null = null;

  return {
    id: 'new-tab',
    load({ workbench, vault, disposables, created }) {
      const content = createNewTabContent({
        vault,
        commands: workbench.commands,
        isMac: workbench.keymap.isMac,
        actions: NEW_TAB_ACTIONS,
        freshVault: created ?? false,
        onError: (error) => showError(workbench.document, t('tabs.noteFailed'), error),
      });
      attach = (workspace) => disposables.add(workspace.setEmptyViewContent(content));
      disposables.add(() => {
        attach = null;
      });
    },
    onLayoutReady(workspace) {
      attach?.(workspace);
    },
  };
})();
