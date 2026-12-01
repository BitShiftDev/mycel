import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { FILE_EXPLORER_HOVER_SOURCE, FileExplorer } from './file-explorer';

/** View-Typ des Dateibaums; derselbe Name wie das Core-Plugin, das Plugins abfragen. */
export const FILE_EXPLORER_VIEW_TYPE = 'file-explorer';

class FileExplorerView extends AngularView<FileExplorer> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(leaf, FileExplorer, injector);
  }

  getViewType(): string {
    return FILE_EXPLORER_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Dateien';
  }

  override getIcon(): string {
    return 'folder';
  }
}

/** Dateibaum als internes Plugin (Bauplan 5, P1), standardmäßig in der linken Seitenleiste. */
export const fileExplorerPlugin: CorePlugin = {
  id: 'file-explorer',
  load({ workbench, injector, disposables }) {
    disposables.add(
      workbench.views.register(
        FILE_EXPLORER_VIEW_TYPE,
        (leaf) => new FileExplorerView(leaf, injector),
      ),
    );
    disposables.add(
      workbench.hoverLinks.registerSource(FILE_EXPLORER_HOVER_SOURCE, {
        display: 'Dateien',
        defaultMod: true,
      }),
    );
  },
  async onLayoutReady(workspace) {
    await workspace.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
  },
};
