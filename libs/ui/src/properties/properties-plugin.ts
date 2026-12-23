import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import { FILE_PROPERTIES_VIEW_TYPE, FilePropertiesView, type WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import type { AllPropertiesPane } from './all-properties-pane';

/** View-Typ wie beim Kern-Plugin `properties`, damit `getLeavesOfType('all-properties')` greift. */
export const ALL_PROPERTIES_VIEW_TYPE = 'all-properties';

class AllPropertiesView extends AngularView<AllPropertiesPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./all-properties-pane').then((module) => module.AllPropertiesPane) },
      injector,
    );
  }

  getViewType(): string {
    return ALL_PROPERTIES_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.allProperties');
  }

  override getIcon(): string {
    return 'list';
  }
}

/**
 * „Alle Eigenschaften“ als internes Plugin (Bauplan 5, P4: Properties), in der linken
 * Seitenleiste; Befehl `properties:open` wie beim Kern-Plugin.
 */
export const allPropertiesPlugin = dockViewPlugin({
  id: 'properties',
  viewType: ALL_PROPERTIES_VIEW_TYPE,
  side: 'left',
  commandName: t('commands.showAllProperties'),
  icon: 'list',
  createView: (leaf, { injector }) => new AllPropertiesView(leaf, injector),
});

/**
 * „Eigenschaften der Notiz“ als internes Plugin (Bauplan 5, P4: Properties), in der rechten
 * Seitenleiste; Befehl `properties:open-local` wie beim Kern-Plugin. Braucht die Eigenschaften
 * aus `markdownEditorPlugin` und lädt deshalb danach.
 */
export const filePropertiesPlugin = dockViewPlugin({
  id: 'file-properties',
  commandId: 'properties:open-local',
  viewType: FILE_PROPERTIES_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showProperties'),
  icon: 'info',
  createView: (leaf, { workbench, vault, metadataCache }) => {
    const properties = workbench.properties;
    if (!properties) throw new Error(t('views.propertiesMissing'));
    return new FilePropertiesView(leaf, {
      vault,
      metadataCache,
      properties,
      icons: workbench.icons,
    });
  },
});
