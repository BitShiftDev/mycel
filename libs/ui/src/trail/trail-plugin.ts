import type { Appearance, Workspace } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/**
 * Der Pfad der neuen Oberfläche: Ein Link öffnet sich als Spalte neben der aktuellen Datei, ältere
 * werden zu Streifen. Das kann der Workspace selbst (`Workspace.followFile`), die Tab-Gruppe
 * zeichnet es; das Plugin schaltet es mit der Oberfläche ein und aus. Klassisch bleiben die Dateien
 * eines Pfads als gewöhnliche Tabs stehen.
 */
export const trailPlugin: CorePlugin = (() => {
  let follow: ((workspace: Workspace) => void) | null = null;

  return {
    id: 'mycel-trail',
    load({ workbench, disposables }) {
      const appearance: Appearance = workbench.appearance;
      follow = (workspace) => {
        const update = () => workspace.setTrailsEnabled(appearance.usesNewDesign);
        update();
        disposables.add(appearance.onCssChange(update));
      };
      disposables.add(() => (follow = null));
    },
    onLayoutReady(workspace) {
      follow?.(workspace);
    },
  };
})();
