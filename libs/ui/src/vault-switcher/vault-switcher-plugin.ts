import { t } from '@mycel/i18n';
import type { CorePlugin } from '../session/core-plugin';
import { OPEN_SETTINGS_COMMAND } from '../settings/settings-plugin';
import { addRibbonAction } from '../workspace/ribbon-action';
import { SWITCH_VAULT_COMMAND, VaultSwitcher } from './vault-switcher';

/**
 * Befehl zum Wechseln des Vaults, dazu dieselben zwei Knöpfe wie in der Fußzeile der linken
 * Seitenleiste am unteren Ende der Ribbon-Leiste: Sie erscheinen, wenn die Seitenleiste zu ist
 * (`app.css`), damit beides immer sichtbar bleibt.
 */
export const vaultSwitcherPlugin: CorePlugin = {
  id: 'vault-switcher',
  load({ workbench, injector, disposables }) {
    const switcher = injector.get(VaultSwitcher);
    disposables.add(
      workbench.commands.register({
        id: SWITCH_VAULT_COMMAND,
        name: t('commands.switchVault'),
        icon: 'vault',
        run: () => switcher.showMenu(),
      }),
    );
    disposables.add(
      addRibbonAction(workbench, {
        icon: 'vault',
        label: t('commands.switchVault'),
        className: 'mycel-ribbon-footer mod-vault',
        run: (event) => switcher.showMenu(event.currentTarget as HTMLElement),
      }),
    );
    disposables.add(
      addRibbonAction(workbench, {
        icon: 'settings',
        label: t('common.settings'),
        commandId: OPEN_SETTINGS_COMMAND,
        className: 'mycel-ribbon-footer',
        run: () => workbench.commands.execute(OPEN_SETTINGS_COMMAND),
      }),
    );
  },
};
