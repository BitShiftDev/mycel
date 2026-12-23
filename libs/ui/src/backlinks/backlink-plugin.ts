import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { BACKLINK_HOVER_SOURCE } from './backlink-ids';
import type { BacklinkPane } from './backlink-pane';

/** View-Typ wie beim gleichnamigen Core-Plugin, damit `getLeavesOfType('backlink')` greift. */
export const BACKLINK_VIEW_TYPE = 'backlink';

class BacklinkView extends AngularView<BacklinkPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./backlink-pane').then((module) => module.BacklinkPane) },
      injector,
    );
  }

  getViewType(): string {
    return BACKLINK_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Backlinks';
  }

  override getIcon(): string {
    // Eigene Icons für ein- und ausgehende Links kommen mit der nächsten Icon-Welle (Bauplan 8.1).
    return 'link';
  }
}

/**
 * Backlinks als internes Plugin (Bauplan 5, P2): Verweise auf die aktive Notiz, standardmäßig in
 * der rechten Seitenleiste.
 */
export const backlinkPlugin = dockViewPlugin({
  id: 'backlink',
  viewType: BACKLINK_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showBacklinks'),
  icon: 'link',
  createView: (leaf, { injector }) => new BacklinkView(leaf, injector),
  load: ({ workbench, disposables }) => {
    disposables.add(
      workbench.hoverLinks.registerSource(BACKLINK_HOVER_SOURCE, {
        display: 'Backlinks',
        defaultMod: true,
      }),
    );
  },
});
