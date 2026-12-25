import { t } from '@mycel/i18n';
import { inject, Service } from '@angular/core';
import { Menu } from '@mycel/api-v2';
import type { RecentVault } from '@mycel/core';
import { VaultSession, type ShellElements } from '../session/vault-session';

export const SWITCH_VAULT_COMMAND = 'app:switch-vault';

function entryTitle(document: Document, vault: RecentVault): DocumentFragment {
  const entry = document.createElement('div');
  entry.className = 'mycel-vault-entry';
  const name = document.createElement('span');
  name.textContent = vault.name;
  const path = document.createElement('span');
  path.className = 'mycel-vault-entry-path';
  path.textContent = vault.path;
  entry.append(name, path);
  const fragment = document.createDocumentFragment();
  fragment.append(entry);
  return fragment;
}

/**
 * Menü zum Wechseln des Vaults. Abweichend vom Vorbild ohne eigenes Verwaltungsfenster: Die
 * zuletzt geöffneten Vaults stehen direkt im Menü, ein Klick wechselt (Bauplan 1, Grundsatz 5).
 */
@Service()
export class VaultSwitcher {
  private readonly session = inject(VaultSession);

  /** Öffnet das Menü über `anchor`; ohne Anker (Befehlspalette) unten neben der Ribbon-Leiste. */
  showMenu(anchor?: HTMLElement): void {
    const workbench = this.session.workbench();
    const current = this.session.info();
    if (!workbench || !current) return;
    const { document } = workbench;
    const shell: ShellElements = {
      ribbonEl: workbench.ribbonContainerEl,
      statusBarEl: workbench.statusBarContainerEl,
    };

    const menu = new Menu(workbench.icons);
    menu.addItem({ title: t('commands.switchVault'), label: true, onClick: () => undefined });
    for (const vault of this.session.recent()) {
      menu.addItem({
        title: entryTitle(document, vault),
        icon: 'vault',
        checked: vault.path === current.root,
        onClick: () => void this.session.open(shell, vault.path),
      });
    }
    menu.addSeparator();
    menu.addItem({
      title: t('menu.openOtherFolder'),
      icon: 'folder-open',
      onClick: () => void this.session.open(shell),
    });
    menu.addItem({
      title: t('welcome.create'),
      icon: 'folder-plus',
      onClick: () => void this.session.create(shell),
    });
    for (const { name, profile } of this.session.device.saved()) {
      menu.addItem({
        title: t('welcome.createNamed', { name }),
        icon: 'folder-plus',
        onClick: () => void this.session.create(shell, profile.id),
      });
    }

    const rect = (anchor ?? workbench.ribbonContainerEl).getBoundingClientRect();
    menu.showAtPosition(
      anchor
        ? { x: rect.left, y: rect.top - 4, above: true }
        : { x: rect.right, y: rect.bottom, above: true },
      document,
    );
  }
}
