import { deviceKind, type Appearance, type Workspace } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/**
 * Der Pfad der neuen Oberfläche: Ein Link öffnet sich als Spalte neben der aktuellen Datei, ältere
 * werden zu Streifen. Das kann der Workspace selbst (`Workspace.followFile`), die Tab-Gruppe
 * zeichnet es; das Plugin schaltet es mit der Oberfläche ein und aus. Klassisch bleiben die Dateien
 * eines Pfads als gewöhnliche Tabs stehen. Auf dem Handy ist neben der Notiz kein Platz: Ein Link
 * ersetzt sie, und die Zurück-Taste führt wieder hin.
 */
export const trailPlugin: CorePlugin = (() => {
  let follow: ((workspace: Workspace) => void) | null = null;

  return {
    id: 'mycel-trail',
    load({ workbench, disposables }) {
      const appearance: Appearance = workbench.appearance;
      follow = (workspace) => {
        const update = () =>
          workspace.setTrailsEnabled(appearance.usesNewDesign && deviceKind() !== 'phone');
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
