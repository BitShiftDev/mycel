import type { Bookmarks, IconRegistry, Workspace, WorkspaceLeaf } from '@mycel/api-v2';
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
 * Das Kontextmenü eines Tabs: teilen, in ein eigenes Fenster verschieben, anheften, schließen,
 * bei Dateien auch das Lesezeichen. Dieselben Aktionen gibt es als Befehle
 * (`workspaceCommandsPlugin`, `bookmarks:bookmark-current-view`), damit nichts nur per Ziehen
 * erreichbar ist.
 */
export function createLeafMenu(
  workspace: Workspace,
  leaf: WorkspaceLeaf,
  icons: IconRegistry,
  report: ReportError,
  bookmarks: Bookmarks | null = null,
): Menu {
  const pinned = leaf.model.view.pinned === true;
  const file = leaf.getViewState().state?.['file'];
  const menu = new Menu(icons);
  if (bookmarks && typeof file === 'string') {
    const document = leaf.containerEl.ownerDocument;
    menu
      .addItem({
        title: bookmarks.findFile(file) ? 'Lesezeichen entfernen' : 'Lesezeichen setzen',
        icon: 'bookmark',
        onClick: () => toggleFileBookmark(bookmarks, document, file),
      })
      .addSeparator();
  }
  return menu
    .addItem({
      title: 'Rechts teilen',
      icon: 'columns-2',
      onClick: () => void workspace.splitLeaf(leaf, 'vertical').catch(report),
    })
    .addItem({
      title: 'Unten teilen',
      icon: 'rows-2',
      onClick: () => void workspace.splitLeaf(leaf, 'horizontal').catch(report),
    })
    .addItem({
      title: 'In neues Fenster verschieben',
      icon: 'external-link',
      disabled: isAloneInWindow(workspace, leaf),
      onClick: () => workspace.moveLeafToWindow(leaf),
    })
    .addSeparator()
    .addItem({
      title: pinned ? 'Lösen' : 'Anheften',
      icon: 'pin',
      onClick: () => leaf.setPinned(!pinned),
    })
    .addItem({ title: 'Schließen', icon: 'x', warning: true, onClick: () => leaf.detach() });
}
