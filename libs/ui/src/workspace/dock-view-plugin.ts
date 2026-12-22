import type { Hotkey, Workspace, WorkspaceLeaf, WorkspaceView } from '@mycel/api-v2';
import type { CorePlugin, CorePluginContext } from '../session/core-plugin';

export interface DockViewPluginOptions {
  /** ID des internen Plugins, zugleich Präfix des Befehls `<id>:open`. */
  readonly id: string;
  /** Eigene ID für den Befehl, der die View zeigt; Standard `<id>:open`. */
  readonly commandId?: string;
  readonly viewType: string;
  readonly side: 'left' | 'right';
  /** Name des Befehls in der Befehlspalette, etwa „Backlinks anzeigen“. */
  readonly commandName: string;
  readonly icon: string;
  /** Tastenkürzel für den Befehl `<id>:open`. */
  readonly hotkeys?: readonly Hotkey[];
  /** Nach dem Zeigen über den Befehl, etwa um ein Eingabefeld zu fokussieren. */
  readonly onReveal?: (leaf: WorkspaceLeaf) => void;
  /**
   * `false`: Den Tab legt das Plugin selbst an, etwa weil es ihn nur in der neuen Oberfläche gibt.
   * Standard: nach dem Wiederherstellen, falls er fehlt.
   */
  readonly openOnReady?: boolean;
  readonly createView: (leaf: WorkspaceLeaf, context: CorePluginContext) => WorkspaceView;
  /** Weitere Anmeldungen beim Laden, etwa Hover-Quellen. */
  readonly load?: (context: CorePluginContext) => void;
}

/**
 * Internes Plugin für eine View in einer Seitenleiste (Bauplan 5, P2: Backlinks, ausgehende
 * Links, Tags): meldet den View-Typ an, legt den Tab nach dem Wiederherstellen an, falls er
 * fehlt, und bietet den Befehl `<id>:open` (oder `commandId`), der ihn zeigt und die
 * Seitenleiste aufklappt.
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
          id: options.commandId ?? `${options.id}:open`,
          name: options.commandName,
          icon: options.icon,
          ...(options.hotkeys ? { hotkeys: options.hotkeys } : {}),
          isEnabled: () => workspace !== null,
          run: () => {
            const current = workspace;
            if (!current) return;
            void current
              .ensureDockLeaf(options.side, options.viewType)
              .then((leaf) => {
                current.revealLeaf(leaf);
                options.onReveal?.(leaf);
              })
              .catch((error: unknown) => console.error('Ansicht ließ sich nicht zeigen:', error));
          },
        }),
      );
      disposables.add(() => {
        workspace = null;
      });
      options.load?.(context);
    },
    onLayoutReady(current) {
      workspace = current;
      if (options.openOnReady === false) return;
      // Nicht abwarten: Der Tab entsteht sofort, seine Ansicht lädt oft erst nach. Sonst kämen
      // die folgenden Plugins der Reihe nach erst dran, und ihre Knöpfe blieben so lange ohne
      // Wirkung. `VaultSession.open` wartet am Ende auf alle Ansichten.
      void current
        .ensureDockLeaf(options.side, options.viewType)
        .catch((error: unknown) => console.error('Ansicht ließ sich nicht anlegen:', error));
    },
  };
}
