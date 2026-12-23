import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import { INBOX_VIEW_TYPE, type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { showError } from '../workspace/offer-undo';
import type { InboxPane } from './inbox-pane';

export const OPEN_INBOX_COMMAND = 'mycel-inbox:open';

class InboxView extends AngularView<InboxPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./inbox-pane').then((module) => module.InboxPane) },
      injector,
    );
  }

  getViewType(): string {
    return INBOX_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.inbox');
  }

  override getIcon(): string {
    return 'inbox';
  }
}

/**
 * Der Eingang als internes Plugin: Hier landen neue Dateien, Mycel schlägt je Datei einen Platz vor,
 * und der Nutzer bestätigt. Er gehört wie die Ordnerseiten zur neuen Oberfläche.
 */
export const inboxPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  return {
    id: INBOX_VIEW_TYPE,
    load({ workbench, injector, disposables }) {
      workspace = null;
      disposables.add(() => (workspace = null));
      disposables.add(
        workbench.views.register(INBOX_VIEW_TYPE, (leaf) => new InboxView(leaf, injector)),
      );
      disposables.add(
        workbench.commands.register({
          id: OPEN_INBOX_COMMAND,
          name: t('commands.openInbox'),
          icon: 'inbox',
          isEnabled: () => workspace !== null && workbench.appearance.usesNewDesign,
          run: () =>
            void workspace
              ?.showInbox()
              .catch((error: unknown) =>
                showError(workbench.document, t('views.inboxFailed'), error),
              ),
        }),
      );
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();
