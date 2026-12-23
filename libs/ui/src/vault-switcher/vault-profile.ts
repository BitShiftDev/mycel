import { t } from '@mycel/i18n';
import { Component, inject, ViewEncapsulation } from '@angular/core';
import { Icon } from '../icons/icon';
import { VaultSession } from '../session/vault-session';
import { OPEN_SETTINGS_COMMAND } from '../settings/settings-plugin';
import { VaultSwitcher } from './vault-switcher';

/**
 * Fußzeile der linken Seitenleiste mit Vault-Wechsler und Einstellungen. Die Klassen sind die,
 * die Themes für diese Stelle kennen (Bauplan 6.3).
 */
@Component({
  selector: 'my-vault-profile',
  imports: [Icon],
  template: `
    <button
      #switcher
      type="button"
      class="workspace-drawer-vault-switcher clickable-icon"
      aria-haspopup="menu"
      [attr.aria-label]="t('commands.switchVault')"
      data-tooltip-position="top"
      (click)="showVaults(switcher)"
    >
      <span class="workspace-drawer-vault-name">{{ session.info()?.name }}</span>
      <span class="mycel-vault-switcher-icon" myIcon="chevrons-up-down" aria-hidden="true"></span>
    </button>
    <div class="workspace-drawer-vault-actions">
      <button
        type="button"
        class="clickable-icon mycel-open-settings"
        [attr.aria-label]="t('common.settings')"
        data-tooltip-position="top"
        [attr.data-tooltip-command]="settingsCommand"
        myIcon="settings"
        (click)="openSettings()"
      ></button>
    </div>
  `,
  styles: `
    .workspace-sidedock-vault-profile {
      display: flex;
      flex: 0 0 auto;
      align-items: center;
      gap: 4px;
      padding: 2px calc(var(--mycel-pane-gap) / 2) 4px;
    }

    .workspace-sidedock-vault-profile button {
      display: flex;
      align-items: center;
      height: 32px;
      border: none;
      border-radius: var(--radius-m);
      background: none;
      color: var(--text-muted);
      font: inherit;
      cursor: pointer;
    }

    .workspace-sidedock-vault-profile button:hover {
      background: var(--background-modifier-hover);
      color: var(--text-normal);
    }

    .workspace-sidedock-vault-profile .workspace-drawer-vault-switcher {
      flex: 1;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
      padding: 0 8px;
    }

    .workspace-drawer-vault-name {
      overflow: hidden;
      color: var(--text-normal);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .mycel-vault-switcher-icon {
      display: flex;
      flex: 0 0 auto;
    }

    .workspace-sidedock-vault-profile .mycel-open-settings {
      justify-content: center;
      width: 32px;
      padding: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'workspace-sidedock-vault-profile' },
})
export class VaultProfile {
  protected readonly t = t;
  protected readonly session = inject(VaultSession);
  private readonly switcher = inject(VaultSwitcher);

  protected readonly settingsCommand = OPEN_SETTINGS_COMMAND;

  protected showVaults(anchor: HTMLElement): void {
    this.switcher.showMenu(anchor);
  }

  protected openSettings(): void {
    this.session.workbench()?.commands.execute(OPEN_SETTINGS_COMMAND);
  }
}
