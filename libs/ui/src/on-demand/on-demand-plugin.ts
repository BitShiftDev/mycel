import type { Workspace } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/**
 * Funktionen, die nicht zum Start gehören: Karteikarten, Drucken und Diagramme. Sie laden gleich
 * nach dem Öffnen des Vaults als eigener Chunk, weil das Startbundle keinen Platz mehr hat. Ein
 * gespeicherter Tab mit einer dieser Ansichten füllt sich, sobald sie angemeldet ist.
 */
export const onDemandPlugin: CorePlugin = (() => {
  let ready: Promise<((workspace: Workspace) => void) | null> = Promise.resolve(null);
  return {
    id: 'on-demand',
    load(context) {
      ready = import('./on-demand-features')
        .then(({ registerFeatures }) =>
          context.disposables.isDisposed ? null : registerFeatures(context),
        )
        .catch((error: unknown) => {
          console.error('Karteikarten, Drucken und Diagramme laden nicht:', error);
          return null;
        });
    },
    onLayoutReady(workspace) {
      void ready.then((start) => start?.(workspace));
    },
  };
})();
