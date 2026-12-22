import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import type { Workspace, WorkspaceLeaf } from '@mycel/api-v2';
import { openConflicts } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { showError } from '../workspace/offer-undo';
import { addStatusBarButton } from '../workspace/status-bar-button';
import type { ConflictsContext, ConflictsPane } from './conflicts-pane';
import { CONFLICTS_VIEW_TYPE, showConflicts } from './show-conflicts';

export const SHOW_CONFLICTS_COMMAND = 'conflicts:open';

class ConflictsView extends AngularView<ConflictsPane> {
  private requested: string | null = null;
  private pane: ComponentRef<ConflictsPane> | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    injector: EnvironmentInjector,
    private readonly context: ConflictsContext,
  ) {
    super(
      leaf,
      { load: () => import('./conflicts-pane').then((module) => module.ConflictsPane) },
      injector,
    );
  }

  getViewType(): string {
    return CONFLICTS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Konflikte';
  }

  override getIcon(): string {
    return 'columns-2';
  }

  // Bewusst `path` statt `file`: Der Tab soll nicht als geöffnete Notiz gelten.
  override getState(): Record<string, unknown> {
    const path = this.instance?.path() ?? this.requested;
    return path === null ? {} : { path };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['path'];
    if (typeof path !== 'string') return;
    this.requested = path;
    this.pane?.setInput('path', path);
  }

  protected override onComponentCreated(ref: ComponentRef<ConflictsPane>): void {
    this.pane = ref;
    ref.setInput('context', this.context);
    ref.setInput('path', this.requested);
  }

  protected override async onClose(): Promise<void> {
    this.pane = null;
    await super.onClose();
  }
}

/**
 * Konflikte als internes Plugin: Anzahl in der Statusleiste, solange es welche gibt, und eine
 * Ansicht mit beiden Fassungen. Unabhängig vom Sync, denn Konfliktkopien entstehen auch, wenn ein
 * anderes Programm eine offene Notiz ändert.
 */
export const conflictsPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  return {
    id: 'conflicts',
    load({ info, workbench, vault, injector, disposables }) {
      workspace = null;
      const context: ConflictsContext = {
        vault,
        resourceBase: info.resourceBase,
        workspace: () => workspace,
      };
      const open = () => {
        if (!workspace) return;
        void showConflicts(workspace, null).catch((error: unknown) =>
          showError(workbench.document, 'Die Konflikte ließen sich nicht zeigen', error),
        );
      };
      disposables.add(
        workbench.views.register(
          CONFLICTS_VIEW_TYPE,
          (leaf) => new ConflictsView(leaf, injector, context),
        ),
      );
      disposables.add(
        workbench.commands.register({
          id: SHOW_CONFLICTS_COMMAND,
          name: 'Konflikte anzeigen',
          icon: 'columns-2',
          isEnabled: () => workspace !== null,
          run: open,
        }),
      );

      const status = addStatusBarButton(workbench, 'plugin-conflicts', open);
      disposables.add(status.disposable);
      const update = () => {
        const count = openConflicts(vault).length;
        status.el.hidden = count === 0;
        status.el.textContent = count === 1 ? '1 Konflikt' : `${count} Konflikte`;
        status.el.title = 'Von diesen Dateien gibt es zwei Fassungen. Klicken zeigt beide.';
      };
      update();
      // Beim Tippen ändert sich nur der Inhalt, nicht die Liste.
      disposables.add(
        vault.on(({ type }) => {
          if (type !== 'modify') scheduleUpdate();
        }),
      );
      let isScheduled = false;
      // Ein Sync meldet viele Dateien auf einmal; gezählt wird danach einmal.
      function scheduleUpdate(): void {
        if (isScheduled) return;
        isScheduled = true;
        setTimeout(() => {
          isScheduled = false;
          update();
        });
      }
    },
    onLayoutReady(current) {
      workspace = current;
    },
    onClose() {
      workspace = null;
    },
  };
})();
