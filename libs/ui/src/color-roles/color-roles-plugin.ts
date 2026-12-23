import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { Workspace, WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { COLOR_ROLES_VIEW_TYPE, SHOW_COLOR_ROLES_COMMAND } from './color-roles-ids';
import type { ColorRolesPane } from './color-roles-pane';

class ColorRolesView extends AngularView<ColorRolesPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./color-roles-pane').then((module) => module.ColorRolesPane) },
      injector,
    );
  }

  getViewType(): string {
    return COLOR_ROLES_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('appearance.colorRoles');
  }

  override getIcon(): string {
    return 'palette';
  }
}

async function show(workspace: Workspace): Promise<void> {
  const leaf = workspace.getLeavesOfType(COLOR_ROLES_VIEW_TYPE)[0] ?? workspace.getLeaf('tab');
  await workspace.setViewState(leaf, { type: COLOR_ROLES_VIEW_TYPE });
  workspace.revealLeaf(leaf);
  workspace.setActiveLeaf(leaf);
}

/**
 * Vorschauseite der Farbrollen als internes Plugin (Bauplan 7, 9.1 Punkt 3): ein Tab im
 * Hauptbereich, erreichbar über den Befehl `theme:show-color-roles` und den Tab „Darstellung“.
 */
export const colorRolesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  return {
    id: 'color-roles',
    load({ workbench, injector, disposables }) {
      workspace = null;
      disposables.add(
        workbench.views.register(
          COLOR_ROLES_VIEW_TYPE,
          (leaf) => new ColorRolesView(leaf, injector),
        ),
      );
      disposables.add(
        workbench.commands.register({
          id: SHOW_COLOR_ROLES_COMMAND,
          name: t('commands.showColorRoles'),
          icon: 'palette',
          isEnabled: () => workspace !== null,
          run: () => {
            if (!workspace) return;
            void show(workspace).catch((error: unknown) =>
              console.error('Farbrollen ließen sich nicht öffnen:', error),
            );
          },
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
