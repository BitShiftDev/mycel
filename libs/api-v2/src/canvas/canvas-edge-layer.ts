import {
  curvePath,
  edgeCurve,
  pointOnCurve,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasSide,
  type EdgeCurve,
} from '@mycel/core/canvas';
import { applyCanvasColor } from './canvas-colors';

const SVG = 'http://www.w3.org/2000/svg';

/** Pfeilspitze mit der Spitze im Ursprung, zeigt nach unten. */
const ARROW = 'M 0 0 L -6 -11 L 6 -11 Z';

/** Drehung der Spitze, damit sie von der Seite aus in den Knoten zeigt. */
const ARROW_ANGLE: Readonly<Record<CanvasSide, number>> = {
  top: 0,
  right: 90,
  bottom: 180,
  left: 270,
};

interface EdgeElements {
  readonly groupEl: SVGGElement;
  readonly displayEl: SVGPathElement;
  readonly hitEl: SVGPathElement;
  readonly fromEndEl: SVGPathElement;
  readonly toEndEl: SVGPathElement;
  labelEl: HTMLElement | null;
}

/**
 * Die Verbindungen eines Canvas: SVG in Weltkoordinaten (`.canvas-edges` mit
 * `.canvas-display-path` und einer breiten `.canvas-interaction-path` zum Anklicken),
 * Beschriftungen als HTML darüber (`.canvas-path-label`).
 */
export class CanvasEdgeLayer {
  readonly svgEl: SVGSVGElement;
  private readonly edges = new Map<string, EdgeElements>();
  private draftEl: SVGPathElement | null = null;

  constructor(private readonly canvasEl: HTMLElement) {
    this.svgEl = canvasEl.ownerDocument.createElementNS(SVG, 'svg');
    this.svgEl.setAttribute('class', 'canvas-edges');
    canvasEl.append(this.svgEl);
  }

  render(canvas: CanvasDocument, selection: ReadonlySet<string>): void {
    const nodes = new Map(canvas.nodes.map((node) => [node.id, node]));
    const shown = new Set<string>();
    for (const edge of canvas.edges) {
      const from = nodes.get(edge.fromNode);
      const to = nodes.get(edge.toNode);
      // Kanten zu fehlenden Knoten bleiben in der Datei, sind aber nicht zu zeichnen.
      if (!from || !to) continue;
      shown.add(edge.id);
      this.draw(edge, edgeCurve(edge, from, to), selection.has(edge.id));
    }
    for (const [id, elements] of this.edges) {
      if (shown.has(id)) continue;
      elements.groupEl.remove();
      elements.labelEl?.remove();
      this.edges.delete(id);
    }
  }

  /** Die Beschriftung einer Kante, falls sie eine hat. */
  labelOf(id: string): HTMLElement | null {
    return this.edges.get(id)?.labelEl ?? null;
  }

  /** Vorschau einer Verbindung, die gerade gezogen wird; `null` entfernt sie. */
  showDraft(curve: EdgeCurve | null): void {
    if (!curve) {
      this.draftEl?.remove();
      this.draftEl = null;
      return;
    }
    if (!this.draftEl) {
      this.draftEl = this.path('canvas-display-path mod-draft');
      this.svgEl.append(this.draftEl);
    }
    this.draftEl.setAttribute('d', curvePath(curve));
  }

  clear(): void {
    this.showDraft(null);
    for (const elements of this.edges.values()) {
      elements.groupEl.remove();
      elements.labelEl?.remove();
    }
    this.edges.clear();
  }

  private draw(edge: CanvasEdge, curve: EdgeCurve, selected: boolean): void {
    const elements = this.edges.get(edge.id) ?? this.create(edge.id);
    const path = curvePath(curve);
    elements.displayEl.setAttribute('d', path);
    elements.hitEl.setAttribute('d', path);
    const end = (el: SVGPathElement, side: CanvasSide, x: number, y: number, show: boolean) => {
      el.setAttribute('transform', `translate(${x} ${y}) rotate(${ARROW_ANGLE[side]})`);
      el.style.display = show ? '' : 'none';
    };
    end(elements.fromEndEl, curve.fromSide, curve.from.x, curve.from.y, edge.fromEnd === 'arrow');
    end(elements.toEndEl, curve.toSide, curve.to.x, curve.to.y, edge.toEnd !== 'none');
    applyCanvasColor(elements.groupEl, edge.color);
    elements.groupEl.classList.toggle('is-selected', selected);

    if (!edge.label) {
      elements.labelEl?.remove();
      elements.labelEl = null;
      return;
    }
    if (!elements.labelEl) {
      const wrapperEl = this.canvasEl.ownerDocument.createElement('div');
      wrapperEl.className = 'canvas-path-label-wrapper';
      const labelEl = this.canvasEl.ownerDocument.createElement('div');
      labelEl.className = 'canvas-path-label';
      wrapperEl.dataset['edgeId'] = edge.id;
      wrapperEl.append(labelEl);
      this.canvasEl.append(wrapperEl);
      elements.labelEl = wrapperEl;
    }
    const middle = pointOnCurve(curve, 0.5);
    elements.labelEl.style.transform = `translate(${middle.x}px, ${middle.y}px)`;
    const textEl = elements.labelEl.firstElementChild;
    if (textEl) textEl.textContent = edge.label;
    applyCanvasColor(elements.labelEl, edge.color);
    elements.labelEl.classList.toggle('is-selected', selected);
  }

  private create(id: string): EdgeElements {
    const groupEl = this.canvasEl.ownerDocument.createElementNS(SVG, 'g');
    groupEl.dataset['edgeId'] = id;
    const displayEl = this.path('canvas-display-path');
    const hitEl = this.path('canvas-interaction-path');
    const fromEndEl = this.path('canvas-path-end');
    const toEndEl = this.path('canvas-path-end');
    fromEndEl.setAttribute('d', ARROW);
    toEndEl.setAttribute('d', ARROW);
    groupEl.append(displayEl, hitEl, fromEndEl, toEndEl);
    this.svgEl.append(groupEl);
    const elements: EdgeElements = {
      groupEl,
      displayEl,
      hitEl,
      fromEndEl,
      toEndEl,
      labelEl: null,
    };
    this.edges.set(id, elements);
    return elements;
  }

  private path(className: string): SVGPathElement {
    const el = this.canvasEl.ownerDocument.createElementNS(SVG, 'path');
    el.setAttribute('class', className);
    return el;
  }
}
