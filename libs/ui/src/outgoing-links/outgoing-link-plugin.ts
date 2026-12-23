import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { OUTGOING_LINK_HOVER_SOURCE } from './outgoing-link-ids';
import type { OutgoingLinkPane } from './outgoing-link-pane';

/** View-Typ wie beim gleichnamigen Core-Plugin. */
export const OUTGOING_LINK_VIEW_TYPE = 'outgoing-link';

class OutgoingLinkView extends AngularView<OutgoingLinkPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./outgoing-link-pane').then((module) => module.OutgoingLinkPane) },
      injector,
    );
  }

  getViewType(): string {
    return OUTGOING_LINK_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.outgoingLinks');
  }

  override getIcon(): string {
    return 'arrow-up-right';
  }
}

/**
 * Ausgehende Links als internes Plugin (Bauplan 5, P2): Ziele der aktiven Notiz, standardmäßig in
 * der rechten Seitenleiste neben den Backlinks.
 */
export const outgoingLinkPlugin = dockViewPlugin({
  id: 'outgoing-link',
  viewType: OUTGOING_LINK_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showOutgoingLinks'),
  icon: 'arrow-up-right',
  createView: (leaf, { injector }) => new OutgoingLinkView(leaf, injector),
  load: ({ workbench, disposables }) => {
    disposables.add(
      workbench.hoverLinks.registerSource(OUTGOING_LINK_HOVER_SOURCE, {
        display: t('views.outgoingLinks'),
        defaultMod: true,
      }),
    );
  },
});
