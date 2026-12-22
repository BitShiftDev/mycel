/**
 * @mycel/core/graph: Knoten und Kanten für Graph und Karte.
 *
 * Wie `@mycel/core/bases` ein eigener Einstieg, damit das Startbundle der App nicht wächst:
 * Importiert wird er nur von Modulen, die erst mit dem ersten Graph geladen werden. Von anderen
 * sind nur Typ-Importe erlaubt.
 */
export {
  buildGraph,
  colorGroupIndices,
  EMPTY_GRAPH,
  localGraph,
  sameGraphStructure,
  type GraphData,
  type GraphFileInfo,
  type GraphFilter,
  type GraphLink,
  type GraphNode,
  type GraphNodeKind,
  type GraphSource,
  type LocalGraphFilter,
} from './graph-data';
