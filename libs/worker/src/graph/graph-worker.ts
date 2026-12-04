import { isGraphLayoutRequest, type GraphLayoutResponse, type MessageEndpoint } from '@mycel/core';
import { ForceLayout } from './force-layout';

/** Zeitgeber, in Tests ersetzbar. */
export interface LayoutScheduler {
  now(): number;
  schedule(callback: () => void): () => void;
}

const timerScheduler: LayoutScheduler = {
  now: () => performance.now(),
  schedule(callback) {
    const handle = setTimeout(callback, 0);
    return () => clearTimeout(handle);
  },
};

/** So lange rechnet der Worker am Stück, bevor er Positionen schickt (etwa ein Bild bei 60 Hz). */
const FRAME_BUDGET_MS = 12;

/**
 * Beantwortet Layout-Nachrichten auf einem Endpunkt; im Worker mit `serveGraphLayout(self)`
 * (Bauplan 5, P4: Graph, Layout im Worker). Solange Bewegung im Layout ist, rechnet er in
 * Häppchen von etwa einem Bild und schickt danach die Positionen, damit Nachrichten wie
 * „Knoten festhalten“ dazwischen ankommen. Liefert eine Funktion zum Abmelden.
 */
export function serveGraphLayout(
  endpoint: MessageEndpoint,
  options: { readonly scheduler?: LayoutScheduler; readonly layout?: ForceLayout } = {},
): () => void {
  const scheduler = options.scheduler ?? timerScheduler;
  const layout = options.layout ?? new ForceLayout();
  let version = 0;
  let animate = true;
  let cancel: (() => void) | null = null;

  const send = () => {
    const positions = layout.positions();
    const response: GraphLayoutResponse = {
      kind: 'mycel:graph-positions',
      version,
      positions,
      running: layout.running,
    };
    // Der Puffer wandert ohne Kopie zum Renderer; `MessagePort` in Tests nimmt dieselbe Liste.
    (endpoint.postMessage as (message: unknown, transfer?: Transferable[]) => void)(response, [
      positions.buffer,
    ]);
  };

  const step = () => {
    cancel = null;
    const start = scheduler.now();
    do layout.tick();
    while (layout.running && scheduler.now() - start < FRAME_BUDGET_MS);
    send();
    if (layout.running) cancel = scheduler.schedule(step);
  };

  /** Rechnet weiter: mit Animation in Häppchen, sonst sofort bis zur Ruhe. */
  const run = () => {
    if (animate) {
      if (!cancel) cancel = scheduler.schedule(step);
      return;
    }
    layout.settle();
    send();
  };

  const stop = () => {
    cancel?.();
    cancel = null;
  };

  const listener = (event: MessageEvent) => {
    const request: unknown = event.data;
    if (!isGraphLayoutRequest(request)) return;
    switch (request.kind) {
      case 'mycel:graph-set':
        version = request.version;
        animate = request.animate;
        stop();
        layout.setGraph(request.ids, request.links, request.forces);
        // Mit Animation sofort einmal senden, damit der Renderer die Startpositionen hat.
        if (animate) send();
        run();
        return;
      case 'mycel:graph-forces':
        layout.setForces(request.forces);
        run();
        return;
      // Ziehen bewegt sich immer mit, auch bei reduzierter Bewegung: Der Knoten folgt der Hand.
      case 'mycel:graph-pin':
        layout.pin(request.index, request.x, request.y);
        if (!cancel) cancel = scheduler.schedule(step);
        return;
      case 'mycel:graph-release':
        layout.release(request.index);
        if (!cancel) cancel = scheduler.schedule(step);
        return;
      case 'mycel:graph-reheat':
        layout.reheat();
        run();
        return;
      case 'mycel:graph-stop':
        stop();
        return;
    }
  };
  endpoint.addEventListener('message', listener);
  endpoint.start?.();
  return () => {
    stop();
    endpoint.removeEventListener('message', listener);
  };
}
