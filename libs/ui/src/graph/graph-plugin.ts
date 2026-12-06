import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import type { Workspace, WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { addRibbonAction } from '../workspace/ribbon-action';
import { GRAPH_HOVER_SOURCE, GRAPH_ID, type GraphMode } from './graph-ids';
import type { GraphPane } from './graph-pane';

/** View-Typen wie beim Kern-Plugin, damit `getLeavesOfType('graph')` von Plugins greift. */
export const GRAPH_VIEW_TYPE = 'graph';
export const LOCAL_GRAPH_VIEW_TYPE = 'localgraph';
/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const OPEN_GRAPH_COMMAND = 'graph:open';
export const OPEN_LOCAL_GRAPH_COMMAND = 'graph:open-local';

class GraphView extends AngularView<GraphPane> {
  /** Zustand aus dem Layout, bis die Komponente da ist. */
  private pendingOptions: Record<string, unknown> = {};

  constructor(
    leaf: WorkspaceLeaf,
    injector: EnvironmentInjector,
    private readonly mode: GraphMode,
  ) {
    // Erst beim Öffnen geladen: Der Graph soll das Startbundle nicht vergrößern.
    super(
      leaf,
      { load: () => import('./graph-pane').then((module) => module.GraphPane) },
      injector,
    );
  }

  getViewType(): string {
    return this.mode === 'local' ? LOCAL_GRAPH_VIEW_TYPE : GRAPH_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.mode === 'local' ? 'Lokaler Graph' : 'Graph';
  }

  override getIcon(): string {
    return this.mode === 'local' ? 'graph-local' : 'graph';
  }

  /** Der lokale Graph merkt sich seine Einstellungen im Tab, der globale in `graph.json`. */
  override getState(): Record<string, unknown> {
    if (this.mode !== 'local') return {};
    const options = this.instance?.localOptions() ?? this.pendingOptions;
    return { options: { ...options } };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    if (this.mode !== 'local') return;
    const options = state['options'];
    this.pendingOptions =
      typeof options === 'object' && options !== null ? { ...(options as object) } : {};
    this.instance?.setLocalOptions(this.pendingOptions);
  }

  protected override onComponentCreated(ref: ComponentRef<GraphPane>): void {
    ref.setInput('mode', this.mode);
    if (this.mode === 'local') ref.instance.setLocalOptions(this.pendingOptions);
  }
}

/** Zeigt den vorhandenen Graph-Tab oder öffnet einen neuen im Hauptbereich. */
async function openGraph(workspace: Workspace): Promise<void> {
  const existing = workspace.getLeavesOfType(GRAPH_VIEW_TYPE)[0];
  if (existing) {
    workspace.revealLeaf(existing);
    workspace.setActiveLeaf(existing);
    return;
  }
  const leaf = workspace.getLeaf('tab');
  await workspace.setViewState(leaf, { type: GRAPH_VIEW_TYPE });
  workspace.setActiveLeaf(leaf);
}

/**
 * Graph-Ansicht als internes Plugin (Bauplan 5, P4: Graph): der ganze Vault als Tab im
 * Hauptbereich, erreichbar über Befehl, Strg+G und einen Knopf in der Ribbon-Leiste. Die
 * Einstellungen stehen wie beim Kern-Plugin in `graph.json`.
 */
export const graphPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  return {
    id: GRAPH_ID,
    load({ workbench, injector, disposables }) {
      workspace = null;
      const open = () => {
        if (!workspace) return;
        void openGraph(workspace).catch((error: unknown) =>
          console.error('Graph ließ sich nicht öffnen:', error),
        );
      };
      disposables.add(
        workbench.views.register(
          GRAPH_VIEW_TYPE,
          (leaf) => new GraphView(leaf, injector, 'global'),
        ),
      );
      disposables.add(
        workbench.commands.register({
          id: OPEN_GRAPH_COMMAND,
          name: 'Graph öffnen',
          icon: 'graph',
          hotkeys: [{ modifiers: ['Mod'], key: 'G' }],
          isEnabled: () => workspace !== null,
          run: open,
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'graph',
          label: 'Graph öffnen',
          commandId: OPEN_GRAPH_COMMAND,
          run: open,
        }),
      );
      disposables.add(
        workbench.hoverLinks.registerSource(GRAPH_HOVER_SOURCE, {
          display: 'Graph',
          defaultMod: true,
        }),
      );
      disposables.add(() => {
        workspace = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();

/**
 * Lokaler Graph in der rechten Seitenleiste: die aktive Notiz mit ihren Nachbarn. Anders als im
 * Vorbild liegt er von Anfang an dort und folgt dem aktiven Tab, statt als eigener Tab neben der
 * Notiz Platz zu nehmen.
 */
export const localGraphPlugin: CorePlugin = dockViewPlugin({
  id: 'localgraph',
  commandId: OPEN_LOCAL_GRAPH_COMMAND,
  viewType: LOCAL_GRAPH_VIEW_TYPE,
  side: 'right',
  commandName: 'Lokalen Graph anzeigen',
  icon: 'graph-local',
  createView: (leaf, { injector }) => new GraphView(leaf, injector, 'local'),
});
