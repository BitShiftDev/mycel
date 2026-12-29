import { Menu, type Workbench, type Workspace } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import { leafMenuItems } from '../workspace/leaf-menu-items';
import { createLeafMenu, type ReportError } from '../workspace/leaf-actions';

const BUTTON = 'mycel-more-button';
/** Wirken auf die offene Datei, wie im Kontextmenü des Dateibaums. */
const FILE_COMMANDS = [
  'file-explorer:rename-file',
  'file-explorer:move-file',
  'file-explorer:duplicate-file',
] as const;
const DELETE_COMMAND = 'app:delete-file';

/**
 * „Mehr“ in der Kopfzeile der offenen Datei. Am Rechner stehen diese Einträge im Kontextmenü des
 * Tabs; auf dem Handy ist bei einer einzelnen Notiz kein Tab zu sehen.
 */
export function addMoreButton(
  workspace: Workspace,
  workbench: Workbench,
  fileAt: (path: string) => VaultFile | null,
  report: ReportError,
): void {
  const leaf = workspace.getMostRecentContentLeaf();
  const header = leaf?.containerEl.querySelector('.view-header');
  if (!leaf || !header) return;
  const file = () => {
    const path = leaf.getViewState().state?.['file'];
    return typeof path === 'string' ? fileAt(path) : null;
  };
  const existing = header.querySelector(`:scope > .${BUTTON}`);
  if (existing || !file()) return existing ? void header.append(existing) : undefined;

  const document = header.ownerDocument;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `clickable-icon ${BUTTON}`;
  button.setAttribute('aria-label', t('editor.toolbarMore'));
  button.setAttribute('aria-haspopup', 'menu');
  const icon = workbench.icons.createElement(document, 'ellipsis-vertical', { placeholder: true });
  if (icon) button.append(icon);
  button.addEventListener('click', (event) => {
    const entry = file();
    const { commands } = workbench;
    workspace.setActiveLeaf(leaf);
    const add = (menu: Menu, id: string, warning = false) => {
      const command = commands.get(id);
      if (!command) return;
      menu.addItem({
        title: command.name,
        icon: command.icon,
        warning,
        onClick: () => void commands.execute(id),
      });
    };
    const menu = createLeafMenu(
      workspace,
      leaf,
      workbench.icons,
      report,
      workbench.bookmarks,
      leafMenuItems(workbench, leaf),
    );
    if (entry) {
      menu.addSeparator();
      for (const id of FILE_COMMANDS) add(menu, id);
      workbench.fileMenus.contribute(menu, { entry, source: 'tab-header', leaf });
      menu.addSeparator();
      add(menu, DELETE_COMMAND, true);
    }
    menu.showAtMouseEvent(event);
  });
  header.append(button);
}
