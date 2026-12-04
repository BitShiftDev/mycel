import type { GraphForces } from '@mycel/core';
import {
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';

interface LayoutNode extends SimulationNodeDatum {
  readonly id: string;
}

type LayoutLink = SimulationLinkDatum<LayoutNode> & {
  readonly source: LayoutNode;
  readonly target: LayoutNode;
};

/** Unterhalb dieser Bewegung gilt das Layout als ruhig. */
const ALPHA_MIN = 0.002;
/** Wärme beim Ziehen eines Knotens: Die Nachbarn folgen, ohne dass alles neu sortiert wird. */
const DRAG_ALPHA_TARGET = 0.3;
/** Höchstzahl an Schritten, wenn ohne Animation fertig gerechnet wird. */
const MAX_INSTANT_TICKS = 400;

/**
 * Übersetzt die Regler (Werte wie in `graph.json`) in d3-Kräfte. Die Faktoren sind so gewählt,
 * dass die Voreinstellungen ein ruhiges, eher dichtes Bild ergeben; Knoten haben bei Zoom 1
 * einige Pixel Radius.
 */
function applyForces(simulation: Simulation<LayoutNode, LayoutLink>, forces: GraphForces): void {
  const links = simulation.force<ReturnType<typeof forceLink<LayoutNode, LayoutLink>>>('link');
  const count = new Map<LayoutNode, number>();
  for (const link of links?.links() ?? []) {
    count.set(link.source, (count.get(link.source) ?? 0) + 1);
    count.set(link.target, (count.get(link.target) ?? 0) + 1);
  }
  links
    ?.distance(forces.linkDistance / 5)
    // Wie d3s Standard (schwächer bei Knoten mit vielen Links), skaliert mit dem Regler.
    .strength(
      (link) =>
        forces.linkStrength /
        Math.max(1, Math.min(count.get(link.source) ?? 1, count.get(link.target) ?? 1)),
    );
  simulation
    .force<ReturnType<typeof forceManyBody<LayoutNode>>>('charge')
    ?.strength(-forces.repelStrength * 12);
  // Zwei Achsenkräfte statt `forceCenter`: Sie ziehen auch unverbundene Knoten heran, die die
  // Abstoßung sonst beliebig weit nach außen triebe.
  const center = forces.centerStrength * 0.1;
  simulation.force<ReturnType<typeof forceX<LayoutNode>>>('x')?.strength(center);
  simulation.force<ReturnType<typeof forceY<LayoutNode>>>('y')?.strength(center);
}

/**
 * Das Layout selbst, ohne Nachrichten: eine d3-Simulation, die schrittweise von außen getaktet
 * wird (`tick`), damit der Worker zwischendurch Positionen senden und Nachrichten annehmen kann.
 */
export class ForceLayout {
  private nodes: LayoutNode[] = [];
  private readonly simulation: Simulation<LayoutNode, LayoutLink>;
  private readonly random: () => number;

  constructor(options: { readonly random?: () => number } = {}) {
    this.random = options.random ?? Math.random;
    this.simulation = forceSimulation<LayoutNode, LayoutLink>()
      .alphaMin(ALPHA_MIN)
      .randomSource(this.random)
      .force('link', forceLink<LayoutNode, LayoutLink>([]))
      .force('charge', forceManyBody<LayoutNode>().theta(0.9).distanceMax(4000))
      .force('x', forceX<LayoutNode>(0))
      .force('y', forceY<LayoutNode>(0))
      .stop();
  }

  get size(): number {
    return this.nodes.length;
  }

  /** Läuft noch Bewegung, also sollte weiter getaktet werden? */
  get running(): boolean {
    return this.simulation.alpha() >= this.simulation.alphaMin();
  }

  /**
   * Setzt einen neuen Graph. Bekannte Knoten behalten ihre Position; neue starten in der Mitte
   * ihrer bereits platzierten Nachbarn. Kommt nur wenig dazu, bleibt das Layout fast ruhig.
   */
  setGraph(ids: readonly string[], links: readonly number[], forces: GraphForces): void {
    const previous = new Map(this.nodes.map((node) => [node.id, node]));
    const nodes: LayoutNode[] = ids.map((id) => {
      const known = previous.get(id);
      return known ? { id, x: known.x, y: known.y, vx: 0, vy: 0 } : { id };
    });
    const known = nodes.filter((node) => node.x !== undefined).length;

    const pairs: LayoutLink[] = [];
    for (let i = 0; i + 1 < links.length; i += 2) {
      const source = nodes[links[i] ?? -1];
      const target = nodes[links[i + 1] ?? -1];
      if (source && target) pairs.push({ source, target });
    }
    if (known > 0) this.placeNewNodes(nodes, pairs);

    this.nodes = nodes;
    // `nodes()` setzt Knoten ohne Position nach d3s Spiralmuster um den Nullpunkt.
    this.simulation.nodes(nodes);
    this.simulation
      .force<ReturnType<typeof forceLink<LayoutNode, LayoutLink>>>('link')
      ?.links(pairs);
    applyForces(this.simulation, forces);
    const fresh = nodes.length === 0 ? 0 : 1 - known / nodes.length;
    this.simulation.alpha(known === 0 ? 1 : Math.max(0.3, fresh)).alphaTarget(0);
  }

  setForces(forces: GraphForces): void {
    applyForces(this.simulation, forces);
    this.simulation.alpha(Math.max(this.simulation.alpha(), 0.3));
  }

  pin(index: number, x: number, y: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.fx = x;
    node.fy = y;
    this.simulation.alphaTarget(DRAG_ALPHA_TARGET);
    if (this.simulation.alpha() < DRAG_ALPHA_TARGET) this.simulation.alpha(DRAG_ALPHA_TARGET);
  }

  release(index: number): void {
    const node = this.nodes[index];
    if (!node) return;
    node.fx = null;
    node.fy = null;
    if (!this.nodes.some((other) => other.fx != null)) this.simulation.alphaTarget(0);
  }

  reheat(): void {
    this.simulation.alpha(1);
  }

  tick(count = 1): void {
    this.simulation.tick(count);
  }

  /** Rechnet ohne Zwischenstände bis zur Ruhe, höchstens {@link MAX_INSTANT_TICKS} Schritte. */
  settle(): void {
    for (let i = 0; i < MAX_INSTANT_TICKS && this.running; i++) this.simulation.tick();
    if (this.running) this.simulation.alpha(0);
  }

  positions(): Float32Array {
    const result = new Float32Array(this.nodes.length * 2);
    this.nodes.forEach((node, index) => {
      result[index * 2] = node.x ?? 0;
      result[index * 2 + 1] = node.y ?? 0;
    });
    return result;
  }

  /** Startet neue Knoten im Schwerpunkt ihrer platzierten Nachbarn, leicht versetzt. */
  private placeNewNodes(nodes: LayoutNode[], links: readonly LayoutLink[]): void {
    const neighbours = new Map<LayoutNode, LayoutNode[]>();
    for (const { source, target } of links) {
      neighbours.set(source, [...(neighbours.get(source) ?? []), target]);
      neighbours.set(target, [...(neighbours.get(target) ?? []), source]);
    }
    const jitter = () => (this.random() - 0.5) * 20;
    for (const node of nodes) {
      if (node.x !== undefined) continue;
      const placed = (neighbours.get(node) ?? []).filter((other) => other.x !== undefined);
      if (placed.length === 0) continue;
      const x = placed.reduce((sum, other) => sum + (other.x ?? 0), 0) / placed.length;
      const y = placed.reduce((sum, other) => sum + (other.y ?? 0), 0) / placed.length;
      node.x = x + jitter();
      node.y = y + jitter();
    }
  }
}
