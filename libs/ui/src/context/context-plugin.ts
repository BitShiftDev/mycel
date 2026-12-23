import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { Appearance, Workspace, WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { CONTEXT_VIEW_TYPE } from './context-ids';
import type { ContextPane } from './context-pane';

export { CONTEXT_VIEW_TYPE };

class ContextView extends AngularView<ContextPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./context-pane').then((module) => module.ContextPane) },
      injector,
    );
  }

  getViewType(): string {
    return CONTEXT_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.context');
  }

  override getIcon(): string {
    return 'network';
  }
}

const dock = dockViewPlugin({
  id: CONTEXT_VIEW_TYPE,
  viewType: CONTEXT_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showContext'),
  icon: 'network',
  openOnReady: false,
  createView: (leaf, { injector }) => new ContextView(leaf, injector),
});

/**
 * Legt „Umfeld“ als ersten Tab der rechten Seitenleiste an und zeigt ihn dort. Der aktive Tab und
 * eine eingeklappte Seitenleiste bleiben, wie sie sind.
 */
async function addContextLeaf(workspace: Workspace): Promise<void> {
  if (workspace.getLeavesOfType(CONTEXT_VIEW_TYPE).length > 0) return;
  const leaf = await workspace.ensureDockLeaf('right', CONTEXT_VIEW_TYPE);
  const tabs = leaf.model.parent;
  if (tabs.children.indexOf(leaf.model) <= 0) return;
  workspace.releaseLeaf(leaf);
  workspace.adoptLeaf(leaf, tabs.id, 0);
}

function report(error: unknown): void {
  console.error('„Umfeld“ ließ sich nicht anlegen:', error);
}

/**
 * „Umfeld“ als internes Plugin: Gliederung, Erwähnungen, Links und Fußnoten der offenen Datei in
 * einer Spalte. Es gehört zur neuen Oberfläche und kommt und geht mit ihr; in der klassischen
 * bleibt die rechte Seitenleiste, wie sie war.
 */
export const contextPlugin: CorePlugin = (() => {
  let appearance: Appearance | null = null;
  let created = false;
  let follow: ((workspace: Workspace) => void) | null = null;

  return {
    id: CONTEXT_VIEW_TYPE,
    load(context) {
      dock.load(context);
      appearance = context.workbench.appearance;
      created = context.created ?? false;
      const { disposables } = context;
      disposables.add(() => {
        appearance = null;
        follow = null;
      });
      follow = (workspace) => {
        const current = context.workbench.appearance;
        let active = current.usesNewDesign;
        disposables.add(
          current.onCssChange(() => {
            if (current.usesNewDesign === active) return;
            active = current.usesNewDesign;
            if (active) void show(workspace).catch(report);
            else for (const leaf of workspace.getLeavesOfType(CONTEXT_VIEW_TYPE)) leaf.detach();
          }),
        );
      };
    },
    async onLayoutReady(workspace) {
      await dock.onLayoutReady?.(workspace);
      follow?.(workspace);
      if (!appearance?.usesNewDesign) return;
      await (created ? show(workspace) : addContextLeaf(workspace)).catch(report);
    },
  };

  /** Beim Umschalten und im neuen Vault ist die Spalte gleich zu sehen. */
  async function show(workspace: Workspace): Promise<void> {
    await addContextLeaf(workspace);
    const leaf = workspace.getLeavesOfType(CONTEXT_VIEW_TYPE)[0];
    if (leaf) workspace.revealLeaf(leaf);
  }
})();
