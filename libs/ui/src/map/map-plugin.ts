import { t } from '@mycel/i18n';
import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import { MAP_VIEW_TYPE, type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import { VaultFile } from '@mycel/core';
import { OPEN_GRAPH_COMMAND } from '../graph/graph-plugin';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { showError } from '../workspace/offer-undo';
import { MAP_HOVER_SOURCE, OPEN_MAP_COMMAND } from './map-ids';
import type { MapPane } from './map-pane';

class MapView extends AngularView<MapPane> {
  /** Datei für die Mitte, bis die Komponente da ist. */
  private pending: string | null = null;

  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(leaf, { load: () => import('./map-pane').then((module) => module.MapPane) }, injector);
  }

  getViewType(): string {
    return MAP_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.map');
  }

  override getIcon(): string {
    return 'graph-local';
  }

  override getState(): Record<string, unknown> {
    const center = this.instance?.center() ?? this.pending;
    return center ? { center } : {};
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    if (typeof state['center'] === 'string') this.startAt(state['center']);
  }

  startAt(path: string): void {
    this.pending = path;
    this.instance?.startAt(path);
  }

  protected override onComponentCreated(ref: ComponentRef<MapPane>): void {
    if (this.pending) ref.instance.startAt(this.pending);
  }
}

/**
 * Die Karte als internes Plugin: die Umgebung der aktuellen Notiz statt des Graphen über den ganzen
 * Vault. Sie gehört zur neuen Oberfläche und bekommt dort auch Strg+G. Der Graph bleibt unter „Mehr“
 * und per Befehl erreichbar; klassisch ändert sich nichts.
 */
export const mapPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  return {
    id: MAP_VIEW_TYPE,
    load({ workbench, injector, disposables }) {
      workspace = null;
      disposables.add(() => (workspace = null));
      const { appearance, commands } = workbench;
      const isAvailable = () => workspace !== null && appearance.usesNewDesign;
      const show = async (path: string | null) => {
        const leaf = await workspace?.showMap();
        if (path && leaf?.view instanceof MapView) leaf.view.startAt(path);
      };
      const open = (path: string | null) =>
        void show(path).catch((error: unknown) =>
          showError(workbench.document, t('views.mapFailed'), error),
        );

      disposables.add(
        workbench.views.register(MAP_VIEW_TYPE, (leaf) => new MapView(leaf, injector)),
      );
      disposables.add(
        commands.register({
          id: OPEN_MAP_COMMAND,
          name: t('commands.openMap'),
          icon: 'graph-local',
          isEnabled: isAvailable,
          run: () => open(workspace?.getActiveFile() ?? null),
        }),
      );
      disposables.add(
        workbench.fileMenus.add((menu, { entry }) => {
          if (!(entry instanceof VaultFile) || !isAvailable()) return;
          menu.addItem({
            title: t('menu.showOnMap'),
            icon: 'graph-local',
            onClick: () => open(entry.path),
          });
        }),
      );
      disposables.add(
        workbench.hoverLinks.registerSource(MAP_HOVER_SOURCE, {
          display: t('views.map'),
          defaultMod: true,
        }),
      );

      // Strg+G gehört immer nur einem der beiden, sonst stünde es als doppelt belegt da.
      const assignHotkey = () => {
        const isNew = appearance.usesNewDesign;
        commands.setDefaultHotkeys(
          OPEN_MAP_COMMAND,
          isNew ? [{ modifiers: ['Mod'], key: 'G' }] : null,
        );
        commands.setDefaultHotkeys(OPEN_GRAPH_COMMAND, isNew ? [] : null);
      };
      let wasNew = appearance.usesNewDesign;
      assignHotkey();
      disposables.add(
        appearance.onCssChange(() => {
          if (appearance.usesNewDesign === wasNew) return;
          wasNew = appearance.usesNewDesign;
          assignHotkey();
        }),
      );
      disposables.add(() => {
        commands.setDefaultHotkeys(OPEN_MAP_COMMAND, null);
        commands.setDefaultHotkeys(OPEN_GRAPH_COMMAND, null);
      });
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();
