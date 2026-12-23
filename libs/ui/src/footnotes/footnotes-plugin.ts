import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import type { FootnotesPane } from './footnotes-pane';

/** View-Typ wie beim gleichnamigen Core-Plugin. */
export const FOOTNOTES_VIEW_TYPE = 'footnotes';

class FootnotesView extends AngularView<FootnotesPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./footnotes-pane').then((module) => module.FootnotesPane) },
      injector,
    );
  }

  getViewType(): string {
    return FOOTNOTES_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.footnotes');
  }

  override getIcon(): string {
    return 'footnote';
  }
}

/** Fußnoten als internes Plugin (Bauplan 5, P4): rechte Seitenleiste, Befehl `footnotes:open`. */
export const footnotesPlugin = dockViewPlugin({
  id: 'footnotes',
  viewType: FOOTNOTES_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showFootnotes'),
  icon: 'footnote',
  createView: (leaf, { injector }) => new FootnotesView(leaf, injector),
});
