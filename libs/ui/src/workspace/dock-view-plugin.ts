import type { Workspace, WorkspaceLeaf, WorkspaceView } from '@mycel/api-v2';
import type { CorePlugin, CorePluginContext } from '../session/core-plugin';

export interface DockViewPluginOptions {
  /** ID des internen Plugins, zugleich Präfix des Befehls `<id>:open`. */
  readonly id: string;
  readonly viewType: string;
  readonly side: 'left' | 'right';
  /** Name des Befehls in der Befehlspalette, etwa „Backlinks anzeigen“. */
  readonly commandName: string;
  readonly icon: string;
  readonly createView: (leaf: WorkspaceLeaf, context: CorePluginContext) => WorkspaceView;
  /** Weitere Anmeldungen beim Laden, etwa Hover-Quellen. */
  readonly load?: (context: CorePluginContext) => void;
}

/**
 * Internes Plugin für eine View in einer Seitenleiste (Bauplan 5, P2: Backlinks, ausgehende
 * Links, Tags): meldet den View-Typ an, legt den Tab nach dem Wiederherstellen an, falls er
 * fehlt, und bietet den Befehl `<id>:open`, der ihn zeigt und die Seitenleiste aufklappt.
 */
export function dockViewPlugin(options: DockViewPluginOptions): CorePlugin {
  let workspace: Workspace | null = null;
  return {
    id: options.id,
    load(context) {
      workspace = null;
      const { workbench, disposables } = context;
      disposables.add(
        workbench.views.register(options.viewType, (leaf) => options.createView(leaf, context)),
      );
      disposables.add(
        workbench.commands.register({
          id: `${options.id}:open`,
          name: options.commandName,
          icon: options.icon,
          isEnabled: () => workspace !== null,
          run: () => {
            const current = workspace;
            if (!current) return;
            void current
              .ensureDockLeaf(options.side, options.viewType)
              .then((leaf) => current.revealLeaf(leaf))
              .catch((error: unknown) => console.error('Ansicht ließ sich nicht zeigen:', error));
          },
        }),
      );
      disposables.add(() => {
        workspace = null;
      });
      options.load?.(context);
    },
    async onLayoutReady(current) {
      workspace = current;
      await current.ensureDockLeaf(options.side, options.viewType);
    },
  };
}
