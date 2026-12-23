import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import type { OutlinePane } from './outline-pane';

/** View-Typ wie beim gleichnamigen Core-Plugin. */
export const OUTLINE_VIEW_TYPE = 'outline';

class OutlineView extends AngularView<OutlinePane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./outline-pane').then((module) => module.OutlinePane) },
      injector,
    );
  }

  getViewType(): string {
    return OUTLINE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.outline');
  }

  override getIcon(): string {
    return 'list-tree';
  }
}

/**
 * Gliederung als internes Plugin (Bauplan 5, P4): Überschriften der aktiven Notiz in der rechten
 * Seitenleiste; der Befehl `outline:open` zeigt sie (auch von Plugins über
 * `app.commands.executeCommandById` genutzt).
 */
export const outlinePlugin = dockViewPlugin({
  id: 'outline',
  viewType: OUTLINE_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showOutline'),
  icon: 'list-tree',
  createView: (leaf, { injector }) => new OutlineView(leaf, injector),
});
