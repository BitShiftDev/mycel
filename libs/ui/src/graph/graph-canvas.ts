import type { GraphColor, GraphForces, GraphLayout } from '@mycel/core';
import {
  colorGroupIndices,
  EMPTY_GRAPH,
  sameGraphStructure,
  type GraphData,
} from '@mycel/core/graph';
import {
  fitCamera,
  INITIAL_CAMERA,
  panBy,
  screenToWorld,
  zoomAt,
  type GraphCamera,
  type Viewport,
} from './graph-camera';
import type { GraphRenderer, GraphRendererFactory } from './graph-renderer';
import { nodeAt, type GraphPalette, type SceneDisplay } from './graph-scene';

/** Ab dieser Bewegung in Pixeln wird aus einem Klick ein Ziehen. */
const DRAG_THRESHOLD = 4;
/** Trefferfläche um kleine Knoten in Bildschirmpixeln. */
const HIT_TOLERANCE = 8;
const KEY_PAN = 60;
const KEY_ZOOM = 1.25;

export interface GraphStyle {
  readonly palette: GraphPalette;
  readonly display: SceneDisplay;
  readonly fontFamily: string;
  /** Treffer je Farbgruppe in Reihenfolge, `null` für Gruppen ohne Ergebnis. */
  readonly groupMatches: readonly (ReadonlySet<string> | null)[];
  readonly groupColors: readonly GraphColor[];
  /** ID des hervorgehobenen Knotens (aktive Notiz, Mittelpunkt), oder `null`. */
  readonly focusedId: string | null;
}

export interface GraphCanvasOptions {
  readonly canvas: HTMLCanvasElement;
  readonly createRenderer: GraphRendererFactory;
  readonly createLayout: () => GraphLayout;
  /** `false` bei reduzierter Bewegung: Das Layout erscheint fertig. */
  readonly animate: boolean;
  /** Klick oder Eingabe auf einem Knoten. */
  readonly onActivate: (index: number, data: GraphData, event: MouseEvent | KeyboardEvent) => void;
  /** Der Zeiger liegt auf einem anderen Knoten (oder keinem, −1). */
  readonly onHover: (index: number, data: GraphData, event: PointerEvent) => void;
  readonly onRunning: (running: boolean) => void;
  readonly onError: (error: unknown) => void;
}

type Gesture =
  | { readonly kind: 'pan'; x: number; y: number }
  | {
      readonly kind: 'node';
      readonly index: number;
      readonly startX: number;
      readonly startY: number;
      dragging: boolean;
    };

/**
 * Zeichenfläche der Graph-Ansicht ohne Angular: verbindet Layout-Worker, Kamera und Renderer und
 * nimmt Maus, Rad und Tastatur entgegen. Sie startet erst, wenn sie eine Größe hat (Tabs in
 * Seitenleisten liegen oft unsichtbar), und zeichnet nur, wenn sich etwas geändert hat.
 *
 * Die Kamera folgt dem Layout, bis der Nutzer selbst verschiebt oder zoomt; „Einpassen“ schaltet
 * das wieder ein. Damit bleibt ein wachsender Graph im Bild, ohne dass man ihn suchen muss.
 */
export class GraphCanvas {
  private layout: GraphLayout | null = null;
  private renderer: GraphRenderer | null = null;
  private started = false;
  private destroyed = false;
  /** Zuletzt an den Worker geschickt. */
  private sent: GraphData = EMPTY_GRAPH;
  /** Graph, zu dem {@link positions} gehört. */
  private rendered: GraphData = EMPTY_GRAPH;
  private positions: Float32Array = new Float32Array();
  private forces: GraphForces | null = null;
  private style: GraphStyle | null = null;
  private groups: Int16Array = new Int16Array();
  private focused = -1;
  private hovered = -1;
  private camera: GraphCamera = INITIAL_CAMERA;
  private viewport: Viewport = { width: 0, height: 0 };
  private follow = true;
  private running = false;
  private gesture: Gesture | null = null;
  private frame: number | null = null;
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly options: GraphCanvasOptions) {
    this.listen();
  }

  /** Neuer Graph; nur bei geänderten Knoten oder Kanten rechnet das Layout neu. */
  setGraph(data: GraphData, forces: GraphForces): void {
    this.forces = forces;
    if (sameGraphStructure(data, this.sent)) {
      this.sent = data;
      if (sameGraphStructure(data, this.rendered)) this.setRendered(data, this.positions);
      return;
    }
    this.sent = data;
    if (data.nodes.length === 0) {
      this.setRendered(data, new Float32Array());
      this.setRunning(false);
    }
    this.layout?.setGraph(data, forces, { animate: this.options.animate });
  }

  setForces(forces: GraphForces): void {
    if (this.forces && sameForces(this.forces, forces)) return;
    this.forces = forces;
    this.layout?.setForces(forces);
  }

  setStyle(style: GraphStyle): void {
    this.style = style;
    this.updateMarks();
    this.requestDraw();
  }

  /** Größe des Zeichenbereichs in CSS-Pixeln; startet beim ersten Mal mit Fläche. */
  resize(width: number, height: number): void {
    this.viewport = { width, height };
    if (width > 0 && height > 0 && !this.started) this.start();
    if (this.follow) this.camera = fitCamera(this.positions, this.viewport);
    this.requestDraw();
  }

  /** Passt den ganzen Graph ein und folgt danach wieder dem Layout. */
  fit(): void {
    this.follow = true;
    this.camera = fitCamera(this.positions, this.viewport);
    this.requestDraw();
  }

  zoom(factor: number): void {
    this.follow = false;
    this.camera = zoomAt(this.camera, this.viewport, factor);
    this.requestDraw();
  }

  reheat(): void {
    this.layout?.reheat();
  }

  destroy(): void {
    this.destroyed = true;
    for (const stop of this.cleanup.splice(0)) stop();
    if (this.frame !== null) this.window?.cancelAnimationFrame(this.frame);
    this.layout?.dispose();
    this.renderer?.destroy();
    this.layout = null;
    this.renderer = null;
  }

  private get window(): Window | null {
    return this.options.canvas.ownerDocument.defaultView;
  }

  private start(): void {
    this.started = true;
    const layout = this.options.createLayout();
    this.layout = layout;
    layout.onPositions((positions, running) => {
      this.setRendered(this.sent, positions);
      this.setRunning(running);
    });
    if (this.sent.nodes.length > 0 && this.forces) {
      layout.setGraph(this.sent, this.forces, { animate: this.options.animate });
    }
    this.options
      .createRenderer(this.options.canvas)
      .then((renderer) => {
        if (this.destroyed) {
          renderer.destroy();
          return;
        }
        this.renderer = renderer;
        this.requestDraw();
      })
      .catch((error: unknown) => this.options.onError(error));
  }

  private setRendered(data: GraphData, positions: Float32Array): void {
    const changed = data !== this.rendered;
    if (changed && !sameGraphStructure(data, this.rendered)) this.hovered = -1;
    this.rendered = data;
    this.positions = positions;
    if (changed) this.updateMarks();
    if (this.follow && !this.gesture) this.camera = fitCamera(positions, this.viewport);
    this.requestDraw();
  }

  private setRunning(running: boolean): void {
    if (running === this.running) return;
    this.running = running;
    this.options.onRunning(running);
  }

  /** Farbgruppen und Fokus zum gezeichneten Graph, nach Knoten-ID statt Index. */
  private updateMarks(): void {
    const style = this.style;
    const nodes = this.rendered.nodes;
    this.groups = style
      ? colorGroupIndices(nodes, style.groupMatches)
      : new Int16Array(nodes.length).fill(-1);
    this.focused = style?.focusedId ? nodes.findIndex((node) => node.id === style.focusedId) : -1;
  }

  private requestDraw(): void {
    if (this.frame !== null || this.destroyed || !this.window) return;
    this.frame = this.window.requestAnimationFrame(() => {
      this.frame = null;
      this.draw();
    });
  }

  private draw(): void {
    const { renderer, style } = this;
    if (!renderer || !style || this.viewport.width <= 0 || this.viewport.height <= 0) return;
    if (this.positions.length < this.rendered.nodes.length * 2) return;
    try {
      renderer.render({
        data: this.rendered,
        positions: this.positions,
        camera: this.camera,
        viewport: this.viewport,
        palette: style.palette,
        display: style.display,
        groups: this.groups,
        groupColors: style.groupColors,
        hovered: this.hovered,
        focused: this.focused,
        fontFamily: style.fontFamily,
      });
      // Für Tests und Fehlersuche: wie viele Knoten das letzte Bild zeigt.
      const drawn = String(this.rendered.nodes.length);
      if (this.options.canvas.dataset['drawnNodes'] !== drawn) {
        this.options.canvas.dataset['drawnNodes'] = drawn;
      }
    } catch (error) {
      this.options.onError(error);
    }
  }

  private worldAt(event: MouseEvent): { x: number; y: number } {
    const rect = this.options.canvas.getBoundingClientRect();
    return screenToWorld(
      this.camera,
      this.viewport,
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
  }

  private hitTest(event: MouseEvent): number {
    const point = this.worldAt(event);
    const multiplier = this.style?.display.nodeSizeMultiplier ?? 1;
    return nodeAt(
      this.rendered,
      this.positions,
      point.x,
      point.y,
      multiplier,
      HIT_TOLERANCE / this.camera.scale,
    );
  }

  private setHovered(index: number, event: PointerEvent): void {
    if (index === this.hovered) return;
    this.hovered = index;
    this.options.canvas.classList.toggle('is-hovering-node', index >= 0);
    this.options.onHover(index, this.rendered, event);
    this.requestDraw();
  }

  private listen(): void {
    const canvas = this.options.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      listener: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      canvas.addEventListener(type, listener, options);
      this.cleanup.push(() => canvas.removeEventListener(type, listener, options));
    };
    on('pointerdown', (event) => this.pointerDown(event));
    on('pointermove', (event) => this.pointerMove(event));
    on('pointerup', (event) => this.pointerUp(event));
    on('pointercancel', () => this.endGesture());
    on('pointerleave', (event) => {
      if (!this.gesture) this.setHovered(-1, event);
    });
    on('wheel', (event) => this.wheel(event), { passive: false });
    on('keydown', (event) => this.keyDown(event));
    // Mittlere Maustaste öffnet wie bei Links einen neuen Tab.
    on('auxclick', (event) => {
      if (event.button !== 1) return;
      const index = this.hitTest(event);
      if (index >= 0) this.options.onActivate(index, this.rendered, event);
    });
  }

  private pointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.options.canvas.focus({ preventScroll: true });
    this.options.canvas.setPointerCapture?.(event.pointerId);
    const index = this.hitTest(event);
    this.gesture =
      index >= 0
        ? { kind: 'node', index, startX: event.clientX, startY: event.clientY, dragging: false }
        : { kind: 'pan', x: event.clientX, y: event.clientY };
  }

  private pointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture) {
      this.setHovered(this.hitTest(event), event);
      return;
    }
    if (gesture.kind === 'pan') {
      this.follow = false;
      this.camera = panBy(this.camera, event.clientX - gesture.x, event.clientY - gesture.y);
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      this.requestDraw();
      return;
    }
    const moved = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (!gesture.dragging && moved < DRAG_THRESHOLD) return;
    gesture.dragging = true;
    this.follow = false;
    const point = this.worldAt(event);
    // Sofort zeichnen, nicht erst mit der nächsten Antwort des Workers: Der Knoten klebt am Zeiger.
    this.positions[gesture.index * 2] = point.x;
    this.positions[gesture.index * 2 + 1] = point.y;
    this.layout?.pin(gesture.index, point.x, point.y);
    this.requestDraw();
  }

  private pointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    this.endGesture();
    if (gesture?.kind !== 'node') return;
    if (!gesture.dragging) this.options.onActivate(gesture.index, this.rendered, event);
  }

  private endGesture(): void {
    const gesture = this.gesture;
    this.gesture = null;
    if (gesture?.kind === 'node' && gesture.dragging) this.layout?.release(gesture.index);
  }

  private wheel(event: WheelEvent): void {
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const factor = Math.exp(-event.deltaY * lines * 0.002);
    const rect = this.options.canvas.getBoundingClientRect();
    this.follow = false;
    this.camera = zoomAt(
      this.camera,
      this.viewport,
      factor,
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
    this.requestDraw();
  }

  private keyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const pan = (dx: number, dy: number) => {
      this.follow = false;
      this.camera = panBy(this.camera, dx, dy);
      this.requestDraw();
    };
    switch (event.key) {
      case 'ArrowLeft':
        pan(KEY_PAN, 0);
        break;
      case 'ArrowRight':
        pan(-KEY_PAN, 0);
        break;
      case 'ArrowUp':
        pan(0, KEY_PAN);
        break;
      case 'ArrowDown':
        pan(0, -KEY_PAN);
        break;
      case '+':
      case '=':
        this.zoom(KEY_ZOOM);
        break;
      case '-':
        this.zoom(1 / KEY_ZOOM);
        break;
      case '0':
        this.fit();
        break;
      case 'Enter': {
        const index = this.hovered >= 0 ? this.hovered : this.focused;
        if (index < 0) return;
        this.options.onActivate(index, this.rendered, event);
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  }
}

function sameForces(a: GraphForces, b: GraphForces): boolean {
  return (
    a.centerStrength === b.centerStrength &&
    a.repelStrength === b.repelStrength &&
    a.linkStrength === b.linkStrength &&
    a.linkDistance === b.linkDistance
  );
}
