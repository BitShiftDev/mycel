import {
  Cell,
  Geometry,
  Graph,
  Point,
  Rectangle,
  ShapeRegistry,
  type CellStyle,
} from '@maxgraph/core';
import { t } from '@mycel/i18n';
import { readCells, type DrawioCell, type DrawioPage } from './drawio-file';
import { safeLabel } from './drawio-label';
import { registerDrawioShapes } from './drawio-shapes';
import { DEFAULT_EDGE, DEFAULT_VERTEX, mapStyle, PAGE_COLOR } from './drawio-style';

/** Weißer Rand um das Diagramm. */
const MARGIN = 16;

export interface DrawioDrawing {
  /** Steht für sich und lässt sich über Breite und Höhe skalieren. */
  readonly svg: SVGSVGElement;
  readonly width: number;
  readonly height: number;
  /** Formen, an deren Stelle ein Rechteck steht. */
  readonly unknownShapes: readonly string[];
}

function geometryFor({ geometry }: DrawioCell): Geometry {
  const result = new Geometry(
    geometry?.x ?? 0,
    geometry?.y ?? 0,
    geometry?.width ?? 0,
    geometry?.height ?? 0,
  );
  if (!geometry) return result;
  result.relative = geometry.isRelative;
  const point = (value: { x: number; y: number } | null) =>
    value ? new Point(value.x, value.y) : null;
  if (geometry.offset) result.offset = point(geometry.offset);
  result.sourcePoint = point(geometry.sourcePoint);
  result.targetPoint = point(geometry.targetPoint);
  if (geometry.points.length > 0) {
    result.points = geometry.points.map(({ x, y }) => new Point(x, y));
  }
  return result;
}

function addCells(graph: Graph, cells: readonly DrawioCell[], document: Document): string[] {
  const unknown = new Set<string>();
  const created = new Map<string, Cell>();
  const edges: { cell: DrawioCell; edge: Cell }[] = [];
  const model = graph.getDataModel();
  graph.batchUpdate(() => {
    for (const cell of cells) {
      if (cell.kind === 'layer') {
        // Die Wurzel selbst; darunter liegen Ebenen, die sich einzeln ausblenden lassen.
        if (cell.parent === null) continue;
        const layer = new Cell();
        layer.setVisible(cell.isVisible);
        model.add(model.getRoot(), layer);
        created.set(cell.id, layer);
        continue;
      }
      const { style, unknownShape } = mapStyle(cell, (name) => ShapeRegistry.get(name) !== null);
      if (unknownShape) unknown.add(unknownShape);
      const parent = created.get(cell.parent ?? '') ?? graph.getDefaultParent();
      const value = safeLabel(cell, document);
      const added =
        cell.kind === 'edge'
          ? graph.insertEdge({ parent, value, style: style as CellStyle })
          : graph.insertVertex({ parent, value, style: style as CellStyle });
      added.setGeometry(geometryFor(cell));
      added.setVisible(cell.isVisible);
      added.setCollapsed(cell.isCollapsed);
      created.set(cell.id, added);
      if (cell.kind === 'edge') edges.push({ cell, edge: added });
    }
    // Erst jetzt: Verbindungen stehen in der Datei oft vor den Formen, an denen sie hängen.
    for (const { cell, edge } of edges) {
      for (const [id, isSource] of [
        [cell.source, true],
        [cell.target, false],
      ] as const) {
        const terminal = id === null ? undefined : created.get(id);
        if (terminal) model.setTerminal(edge, terminal, isSource);
      }
    }
  });
  return [...unknown];
}

/** Zeichnet eine Seite als eigenständiges SVG. */
export function renderDrawio(page: DrawioPage, document: Document): DrawioDrawing {
  registerDrawioShapes();
  // maxGraph misst Beschriftungen beim Zeichnen; dafür muss der Behälter im Dokument hängen.
  const stage = document.createElement('div');
  stage.className = 'drawio-stage';
  document.body.append(stage);
  const graph = new Graph(stage, undefined, []);
  // Immer HTML: `safeLabel` hat die Beschriftungen vorher geprüft oder maskiert.
  graph.isHtmlLabel = () => true;
  try {
    const styles = graph.getStylesheet();
    Object.assign(styles.getDefaultVertexStyle(), DEFAULT_VERTEX);
    Object.assign(styles.getDefaultEdgeStyle(), DEFAULT_EDGE);
    graph.setEnabled(false);
    // Kein Knopf zum Zuklappen: Das Bild ist nur zum Ansehen.
    graph.options.foldingEnabled = false;
    graph.setTooltips(false);
    graph.setConnectable(false);
    const unknownShapes = addCells(graph, readCells(page.model), document);
    const bounds = graph.getGraphBounds();
    const area = new Rectangle(
      Math.floor(bounds.x - MARGIN),
      Math.floor(bounds.y - MARGIN),
      Math.ceil(bounds.width + 2 * MARGIN),
      Math.ceil(bounds.height + 2 * MARGIN),
    );
    const svg = stage.querySelector('svg');
    if (!svg) throw new Error(t('drawio.drawFailed'));
    svg.remove();
    svg.removeAttribute('style');
    // Die Farben sind für weißes Papier gewählt, auch in der dunklen Oberfläche.
    svg.style.background = PAGE_COLOR;
    svg.setAttribute('viewBox', `${area.x} ${area.y} ${area.width} ${area.height}`);
    svg.setAttribute('width', String(area.width));
    svg.setAttribute('height', String(area.height));
    svg.setAttribute('class', 'drawio-svg');
    svg.setAttribute('role', 'group');
    return { svg, width: area.width, height: area.height, unknownShapes };
  } finally {
    graph.destroy();
    stage.remove();
  }
}
