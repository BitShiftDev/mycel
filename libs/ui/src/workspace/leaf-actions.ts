import { t } from '@mycel/i18n';
import type {
  Bookmarks,
  IconRegistry,
  MenuItemOptions,
  Workspace,
  WorkspaceLeaf,
} from '@mycel/api-v2';
import { Menu } from '@mycel/api-v2';
import { toggleFileBookmark } from '../bookmarks/bookmark-actions';

/** Meldet Fehler aus asynchronen Aktionen, statt sie zu verschlucken. */
export type ReportError = (error: unknown) => void;

/** Ob ein Tab schon allein in einem eigenen Fenster steht; „In neues Fenster“ ergäbe dann nichts. */
export function isAloneInWindow(workspace: Workspace, leaf: WorkspaceLeaf): boolean {
  const window = workspace.layout.windowOf(leaf.model);
  return window !== null && workspace.layout.leaves(window).length === 1;
}

/**
 * Der Tab neben dem gegebenen in derselben Tab-Gruppe, am Ende der Leiste von vorn bzw. hinten
 * beginnend (`step` 1 = nächster, -1 = voriger). Ohne zweiten Tab gibt es keinen.
 */
export function neighbourLeaf(
  workspace: Workspace,
  leaf: WorkspaceLeaf,
  step: 1 | -1,
): WorkspaceLeaf | null {
  const tabs = leaf.model.parent.children;
  const index = tabs.indexOf(leaf.model);
  if (index < 0 || tabs.length < 2) return null;
  const target = tabs[(index + step + tabs.length) % tabs.length];
  return target ? workspace.getLeafById(target.id) : null;
}

/**
 * Das Kontextmenü eines Tabs: teilen, in ein eigenes Fenster verschieben, anheften, schließen,
 * bei Dateien auch das Lesezeichen und Einträge anderer interner Plugins (`extra`). Dieselben Aktionen gibt es als Befehle
 * (`workspaceCommandsPlugin`, `bookmarks:bookmark-current-view`), damit nichts nur per Ziehen
 * erreichbar ist.
 */
export function createLeafMenu(
  workspace: Workspace,
  leaf: WorkspaceLeaf,
  icons: IconRegistry,
  report: ReportError,
  bookmarks: Bookmarks | null = null,
  extra: readonly MenuItemOptions[] = [],
): Menu {
  const pinned = leaf.model.view.pinned === true;
  const file = leaf.getViewState().state?.['file'];
  const menu = new Menu(icons);
  if (bookmarks && typeof file === 'string') {
    const document = leaf.containerEl.ownerDocument;
    menu
      .addItem({
        title: bookmarks.findFile(file) ? t('menu.removeBookmark') : t('menu.addBookmark'),
        icon: 'bookmark',
        onClick: () => toggleFileBookmark(bookmarks, document, file),
      })
      .addSeparator();
  }
  for (const item of extra) menu.addItem(item);
  if (extra.length > 0) menu.addSeparator();
  if (!workspace.layout.singlePane) {
    menu
      .addItem({
        title: t('menu.splitRight'),
        icon: 'columns-2',
        onClick: () => void workspace.splitLeaf(leaf, 'vertical').catch(report),
      })
      .addItem({
        title: t('menu.splitDown'),
        icon: 'rows-2',
        onClick: () => void workspace.splitLeaf(leaf, 'horizontal').catch(report),
      })
      .addItem({
        title: t('menu.moveToWindow'),
        icon: 'external-link',
        disabled: isAloneInWindow(workspace, leaf),
        onClick: () => workspace.moveLeafToWindow(leaf),
      })
      .addSeparator();
  }
  return menu
    .addItem({
      title: pinned ? t('menu.unpin') : t('menu.pin'),
      icon: 'pin',
      onClick: () => leaf.setPinned(!pinned),
    })
    .addItem({ title: t('common.close'), icon: 'x', warning: true, onClick: () => leaf.detach() });
}
