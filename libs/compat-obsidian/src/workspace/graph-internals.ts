/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): die Graph-Ansichten, wie sie `internalPlugins.plugins.graph`
 * unter `views` anbietet. Hover Editor erzeugt damit einen Wegwerf-Graphen, holt sich über
 * `engine.constructor` die Klasse der Physik und ersetzt `onNodeHover`, um Seitenvorschauen auch
 * für unaufgelöste Knoten zu zeigen.
 *
 * Mycels Graph läuft anders (PixiJS, Layout im Worker) und meldet seine Hover-Ereignisse selbst
 * an `workspace.hoverLinks`. Die Hülle hier hat deshalb keine Wirkung auf den Graphen; sie lässt
 * Plugins nur laden, die Methoden der Klasse einwickeln. Was sie dort einbauen, ist in Mycel
 * nicht zu sehen.
 */
export class GraphEngine {
  /** Der Zeiger liegt auf einem Knoten; Typen wie bei Obsidian: `file`, `unresolved`, `tag` … */
  onNodeHover(_event: Event, _id: string, _type: string, ..._rest: unknown[]): void {}

  onNodeUnhover(): void {}
}

/** Das, was eine Graph-Ansicht an Plugins herausgibt; ohne `renderer`, weil es keinen Worker gibt. */
export interface GraphViewInternals {
  readonly leaf: unknown;
  readonly engine: GraphEngine;
  readonly renderer: null;
}

export interface GraphViews {
  graph(leaf: unknown): GraphViewInternals;
  localgraph(leaf: unknown): GraphViewInternals;
}

export function createGraphViews(): GraphViews {
  const create = (leaf: unknown): GraphViewInternals => ({
    leaf,
    engine: new GraphEngine(),
    renderer: null,
  });
  return { graph: create, localgraph: create };
}
