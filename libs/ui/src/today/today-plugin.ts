import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import {
  EMPTY_VIEW_TYPE,
  TODAY_VIEW_TYPE,
  type Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { showError } from '../workspace/offer-undo';
import type { TodayPane } from './today-pane';

export const OPEN_TODAY_PAGE_COMMAND = 'mycel-today:open';

class TodayView extends AngularView<TodayPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./today-pane').then((module) => module.TodayPane) },
      injector,
    );
  }

  getViewType(): string {
    return TODAY_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.today');
  }

  override getIcon(): string {
    return 'calendar';
  }
}

/** Ob im Hauptbereich nichts offen ist als ein leerer Tab. */
function isUntouched(workspace: Workspace): boolean {
  const [group, ...more] = workspace.snapshot().main.children;
  return (
    more.length === 0 &&
    group?.kind === 'tabs' &&
    group.leaves.length === 1 &&
    group.leaves[0]?.viewType === EMPTY_VIEW_TYPE
  );
}

/**
 * Die Startansicht „Heute“ als internes Plugin: nächste Vorlesung, Tagesnotiz, Aufgaben, Klausuren
 * und zuletzt Bearbeitetes. In der neuen Oberfläche steht sie da, wo sonst nach dem Start ein leerer
 * Tab stünde; offene Dateien vom letzten Mal bleiben, wie sie sind.
 */
export const todayPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let showOnStart: (() => Promise<unknown>) | null = null;

  return {
    id: TODAY_VIEW_TYPE,
    load({ workbench, vault, injector, disposables, created }) {
      workspace = null;
      const show = () =>
        workspace
          ?.showToday()
          .catch((error: unknown) =>
            showError(workbench.document, t('views.todayFailed'), error),
          ) ?? Promise.resolve();
      disposables.add(
        workbench.views.register(TODAY_VIEW_TYPE, (leaf) => new TodayView(leaf, injector)),
      );
      disposables.add(
        workbench.commands.register({
          id: OPEN_TODAY_PAGE_COMMAND,
          name: t('commands.openToday'),
          icon: 'calendar',
          isEnabled: () => workspace !== null && workbench.appearance.usesNewDesign,
          run: () => void show(),
        }),
      );
      showOnStart = async () => {
        // In einem neuen oder leeren Vault hilft der leere Tab mit Myko mehr.
        const hasContent = !created && vault.files().length > 0;
        if (!workbench.appearance.usesNewDesign || !hasContent) return;
        if (workspace && isUntouched(workspace)) await show();
      };
      disposables.add(() => {
        workspace = null;
        showOnStart = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
      // Nicht abwarten: Die Plugins danach, etwa der Kalender, bekommen erst dann ihren Workspace,
      // und ein Klick in der Navigation ginge solange ins Leere.
      void showOnStart?.();
      showOnStart = null;
    },
  };
})();
