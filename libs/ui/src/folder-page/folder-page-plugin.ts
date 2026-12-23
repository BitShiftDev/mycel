import { t } from '@mycel/i18n';
import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import { FOLDER_PAGE_VIEW_TYPE, type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import { VaultFolder, type Vault } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';
import { showError } from '../workspace/offer-undo';
import { AngularView } from '../workspace/angular-view';
import type { FolderPagePane } from './folder-page-pane';

/** Öffnet die Seite des Ordners, in dem die aktive Datei liegt. */
export const OPEN_FOLDER_PAGE_COMMAND = 'mycel-folder:open';

/** Die Seite eines Ordners als Tab. Sie folgt dem Ordner, wenn er umbenannt wird. */
class FolderPageView extends AngularView<FolderPagePane> {
  private path = '/';
  private folder: VaultFolder | null = null;
  private ref: ComponentRef<FolderPagePane> | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    injector: EnvironmentInjector,
    private readonly vault: Vault,
  ) {
    super(
      leaf,
      { load: () => import('./folder-page-pane').then((module) => module.FolderPagePane) },
      injector,
    );
    this.disposables.add(vault.on(() => this.followFolder()));
  }

  getViewType(): string {
    return FOLDER_PAGE_VIEW_TYPE;
  }

  getDisplayText(): string {
    if (this.path === '/') return this.vault.name || 'Vault';
    return this.path.slice(this.path.lastIndexOf('/') + 1);
  }

  override getIcon(): string {
    return 'folder-open';
  }

  override getState(): Record<string, unknown> {
    return { folder: this.path };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['folder'];
    if (typeof path !== 'string' || path === '') return;
    this.folder = this.vault.getFolder(path);
    this.show(this.folder?.path ?? path);
  }

  protected override onComponentCreated(ref: ComponentRef<FolderPagePane>): void {
    this.ref = ref;
    ref.setInput('path', this.path);
  }

  protected override async onClose(): Promise<void> {
    this.ref = null;
    await super.onClose();
  }

  private show(path: string): void {
    this.path = path;
    this.ref?.setInput('path', path);
    this.updateHeader();
  }

  /** Umbenannt oder verschoben, auch über einen Ordner darüber; gelöscht schließt den Tab. */
  private followFolder(): void {
    if (!this.folder) return;
    const { path } = this.folder;
    if (this.vault.getFolder(path) !== this.folder) this.leaf.detach();
    else if (path !== this.path) this.show(path);
  }
}

/**
 * Seiten für Ordner als internes Plugin: Ein Ordner mit Terminen zeigt je Termin Skript,
 * Mitschrift, Zusammenfassung und Übung und was davon fehlt, jeder andere eine einfache Liste. Sie
 * gehören zur neuen Oberfläche; in der klassischen klappt ein Klick den Ordner wie gewohnt auf.
 */
export const folderPagePlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  return {
    id: FOLDER_PAGE_VIEW_TYPE,
    load({ workbench, vault, injector, disposables }) {
      workspace = null;
      disposables.add(() => (workspace = null));
      disposables.add(
        workbench.views.register(
          FOLDER_PAGE_VIEW_TYPE,
          (leaf) => new FolderPageView(leaf, injector, vault),
        ),
      );
      const isAvailable = () => workspace !== null && workbench.appearance.usesNewDesign;
      const open = (path: string) =>
        void workspace
          ?.showFolder(path)
          .catch((error: unknown) =>
            showError(workbench.document, t('views.folderPageFailed'), error),
          );
      disposables.add(
        workbench.commands.register({
          id: OPEN_FOLDER_PAGE_COMMAND,
          name: t('commands.openFolderPage'),
          icon: 'folder-open',
          isEnabled: isAvailable,
          run: () => {
            const file = vault.getFile(workspace?.getActiveFile() ?? '');
            open(file?.parent?.path ?? '/');
          },
        }),
      );
      disposables.add(
        workbench.fileMenus.add((menu, { entry }) => {
          const folder = entry instanceof VaultFolder ? entry : entry.parent;
          if (!folder || !isAvailable()) return;
          menu.addItem({
            title: folder === entry ? t('menu.openFolderPage') : t('menu.openFolderOfFile'),
            icon: 'folder-open',
            onClick: () => open(folder.path),
          });
        }),
      );
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();
