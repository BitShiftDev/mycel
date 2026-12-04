import { Emitter, type Unsubscribe } from '../events/emitter';
import type { MessageEndpoint } from '../metadata/metadata-protocol';
import type { GraphData } from './graph-data';
import type { GraphForces } from './graph-options';

/**
 * Kraftbasiertes Layout der Graph-Ansicht im Worker (Bauplan 5, P4: Graph, „Layout im Worker“).
 * Der Renderer schickt Knoten, Kanten und Kräfte; der Worker rechnet und meldet nach jedem
 * Schritt alle Positionen als `Float32Array` (`x0, y0, x1, y1, …`, Reihenfolge der Knoten).
 * Positionen bleiben je Knoten-ID erhalten, wenn sich der Graph ändert; neue Knoten starten bei
 * ihren Nachbarn. So springt das Bild nicht, wenn eine Notiz dazukommt.
 */
export type GraphLayoutRequest =
  | {
      readonly kind: 'mycel:graph-set';
      /** Zählt mit jedem Graph hoch; Positionen eines älteren Graphen verwirft der Client. */
      readonly version: number;
      readonly ids: readonly string[];
      readonly degrees: readonly number[];
      /** Kanten als Indizes, paarweise: Quelle, Ziel, Quelle, Ziel … */
      readonly links: readonly number[];
      readonly forces: GraphForces;
      /** `false` rechnet das Layout fertig und meldet nur das Ergebnis (reduzierte Bewegung). */
      readonly animate: boolean;
    }
  | { readonly kind: 'mycel:graph-forces'; readonly forces: GraphForces }
  /** Hält einen Knoten fest, etwa beim Ziehen. */
  | {
      readonly kind: 'mycel:graph-pin';
      readonly index: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly kind: 'mycel:graph-release'; readonly index: number }
  /** Ordnet den Graph neu an, ausgehend von den aktuellen Positionen. */
  | { readonly kind: 'mycel:graph-reheat' }
  | { readonly kind: 'mycel:graph-stop' };

export interface GraphLayoutResponse {
  readonly kind: 'mycel:graph-positions';
  readonly version: number;
  readonly positions: Float32Array;
  /** `false`, sobald das Layout zur Ruhe gekommen ist. */
  readonly running: boolean;
}

const REQUEST_KINDS = new Set<string>([
  'mycel:graph-set',
  'mycel:graph-forces',
  'mycel:graph-pin',
  'mycel:graph-release',
  'mycel:graph-reheat',
  'mycel:graph-stop',
]);

export function isGraphLayoutRequest(value: unknown): value is GraphLayoutRequest {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return typeof kind === 'string' && REQUEST_KINDS.has(kind);
}

export function isGraphLayoutResponse(value: unknown): value is GraphLayoutResponse {
  const candidate = value as Partial<GraphLayoutResponse> | null;
  return (
    candidate?.kind === 'mycel:graph-positions' &&
    typeof candidate.version === 'number' &&
    candidate.positions instanceof Float32Array
  );
}

/** Wandelt einen Graph in die Nachricht für den Worker. */
export function graphLayoutRequest(
  version: number,
  data: GraphData,
  forces: GraphForces,
  animate: boolean,
): GraphLayoutRequest {
  const links: number[] = [];
  for (const link of data.links) links.push(link.source, link.target);
  return {
    kind: 'mycel:graph-set',
    version,
    ids: data.nodes.map((node) => node.id),
    degrees: data.nodes.map((node) => node.degree),
    links,
    forces,
    animate,
  };
}

/** Schnittstelle der Graph-Ansicht zum Layout; in der App ein Worker je offenem Graph. */
export interface GraphLayout {
  setGraph(data: GraphData, forces: GraphForces, options?: { readonly animate?: boolean }): void;
  setForces(forces: GraphForces): void;
  pin(index: number, x: number, y: number): void;
  release(index: number): void;
  reheat(): void;
  /** Positionen zum zuletzt gesetzten Graph. */
  onPositions(listener: (positions: Float32Array, running: boolean) => void): Unsubscribe;
  dispose(): void;
}

/** {@link GraphLayout} über einen Worker, der `serveGraphLayout` aus `@mycel/worker` ausführt. */
export class WorkerGraphLayout implements GraphLayout {
  private version = 0;
  private readonly positions = new Emitter<{ positions: Float32Array; running: boolean }>();
  private readonly listener = (event: MessageEvent) => this.receive(event.data);
  private disposed = false;

  constructor(
    private readonly endpoint: MessageEndpoint,
    /** Beendet den Worker beim Freigeben, wenn er nur diesem Graph gehört. */
    private readonly terminate?: () => void,
  ) {
    endpoint.addEventListener('message', this.listener);
    endpoint.start?.();
  }

  setGraph(data: GraphData, forces: GraphForces, options: { animate?: boolean } = {}): void {
    this.version++;
    this.post(graphLayoutRequest(this.version, data, forces, options.animate ?? true));
  }

  setForces(forces: GraphForces): void {
    this.post({ kind: 'mycel:graph-forces', forces });
  }

  pin(index: number, x: number, y: number): void {
    this.post({ kind: 'mycel:graph-pin', index, x, y });
  }

  release(index: number): void {
    this.post({ kind: 'mycel:graph-release', index });
  }

  reheat(): void {
    this.post({ kind: 'mycel:graph-reheat' });
  }

  onPositions(listener: (positions: Float32Array, running: boolean) => void): Unsubscribe {
    return this.positions.on(({ positions, running }) => listener(positions, running));
  }

  dispose(): void {
    if (this.disposed) return;
    this.post({ kind: 'mycel:graph-stop' });
    this.disposed = true;
    this.endpoint.removeEventListener('message', this.listener);
    this.terminate?.();
  }

  private post(request: GraphLayoutRequest): void {
    if (!this.disposed) this.endpoint.postMessage(request);
  }

  private receive(response: unknown): void {
    if (!isGraphLayoutResponse(response) || response.version !== this.version) return;
    this.positions.emit({ positions: response.positions, running: response.running });
  }
}
