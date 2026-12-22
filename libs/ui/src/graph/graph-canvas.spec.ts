import {
  DEFAULT_GRAPH_OPTIONS,
  forcesFromOptions,
  type GraphForces,
  type GraphLayout,
} from '@mycel/core';
import type { GraphData } from '@mycel/core/graph';
import { GraphCanvas, type GraphStyle } from './graph-canvas';
import type { GraphRenderer } from './graph-renderer';
import type { GraphFrame, GraphPalette } from './graph-scene';

const forces = forcesFromOptions(DEFAULT_GRAPH_OPTIONS);
const color = { rgb: 0, alpha: 1 };
const palette = Object.fromEntries(
  [
    'node',
    'focused',
    'tag',
    'attachment',
    'unresolved',
    'line',
    'highlightFill',
    'highlightLine',
    'arrow',
    'text',
  ].map((key) => [key, color]),
) as unknown as GraphPalette;
const style: GraphStyle = {
  palette,
  display: {
    showArrow: false,
    textFadeMultiplier: 0,
    nodeSizeMultiplier: 1,
    lineSizeMultiplier: 1,
  },
  fontFamily: 'sans-serif',
  groupMatches: [new Set(['b.md'])],
  groupColors: [{ rgb: 1, a: 1 }],
  focusedId: 'a.md',
};

const node = (id: string) => ({ id, kind: 'note' as const, label: id, target: id, degree: 1 });
const graph: GraphData = { nodes: [node('a.md'), node('b.md')], links: [{ source: 0, target: 1 }] };

/** Layout-Attrappe: merkt sich Aufrufe, Positionen schickt der Test. */
class FakeLayout implements GraphLayout {
  readonly calls: string[] = [];
  private listener: ((positions: Float32Array, running: boolean) => void) | null = null;
  setGraph(data: GraphData): void {
    this.calls.push(`set:${data.nodes.length}`);
  }
  setForces(next: GraphForces): void {
    this.calls.push(`forces:${next.repelStrength}`);
  }
  pin(index: number, x: number, y: number): void {
    this.calls.push(`pin:${index}:${Math.round(x)}:${Math.round(y)}`);
  }
  release(index: number): void {
    this.calls.push(`release:${index}`);
  }
  reheat(): void {
    this.calls.push('reheat');
  }
  onPositions(listener: (positions: Float32Array, running: boolean) => void) {
    this.listener = listener;
    return () => (this.listener = null);
  }
  dispose(): void {
    this.calls.push('dispose');
  }
  send(positions: number[], running = true): void {
    this.listener?.(new Float32Array(positions), running);
  }
}

function setup() {
  const canvasEl = document.createElement('canvas');
  document.body.append(canvasEl);
  canvasEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  const layout = new FakeLayout();
  const frames: GraphFrame[] = [];
  const renderer: GraphRenderer = { render: (frame) => frames.push(frame), destroy: vi.fn() };
  const activate = vi.fn();
  const hover = vi.fn();
  const running = vi.fn();
  const canvas = new GraphCanvas({
    canvas: canvasEl,
    createRenderer: async () => renderer,
    createLayout: () => layout,
    animate: true,
    onActivate: (index, data, event) => activate(data.nodes[index]?.id, event.type),
    onHover: (index, data) => hover(data.nodes[index]?.id ?? null),
    onRunning: running,
    onError: (error) => {
      throw error;
    },
  });
  return { canvas, canvasEl, layout, frames, renderer, activate, hover, running };
}

/** Wartet auf den Renderer und das nächste Bild. */
async function nextFrame(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
}

function pointer(type: string, x: number, y: number, button = 0): PointerEvent {
  const EventType = (globalThis.PointerEvent ?? MouseEvent) as typeof MouseEvent;
  return new EventType(type, { clientX: x, clientY: y, button, bubbles: true }) as PointerEvent;
}

describe('GraphCanvas', () => {
  it('startet Layout und Renderer erst mit einer Größe und zeichnet nach Positionen', async () => {
    const { canvas, canvasEl, layout, frames, running } = setup();
    canvas.setGraph(graph, forces);
    canvas.setStyle(style);
    expect(layout.calls).toEqual([]);

    canvas.resize(200, 100);
    expect(layout.calls).toEqual(['set:2']);
    layout.send([-10, 0, 10, 0]);
    await nextFrame();
    const frame = frames.at(-1);
    expect(frame?.data).toBe(graph);
    expect(frame?.focused).toBe(0);
    expect([...(frame?.groups ?? [])]).toEqual([-1, 0]);
    // Die Kamera folgt dem Layout, solange niemand selbst verschiebt.
    expect(frame?.camera.x).toBe(0);
    expect(running).toHaveBeenCalledWith(true);
    expect(canvasEl.dataset['drawnNodes']).toBe('2');
    canvas.destroy();
    expect(layout.calls.at(-1)).toBe('dispose');
  });

  it('schickt gleiche Strukturen nicht erneut und Kräfte nur bei Änderung', () => {
    const { canvas, layout } = setup();
    canvas.resize(200, 100);
    canvas.setGraph(graph, forces);
    canvas.setGraph({ ...graph, nodes: graph.nodes.map((n) => ({ ...n, label: 'neu' })) }, forces);
    canvas.setForces(forces);
    canvas.setForces({ ...forces, repelStrength: 3 });
    expect(layout.calls).toEqual(['set:2', 'forces:3']);
    canvas.destroy();
  });

  it('öffnet bei Klick, zieht bei Bewegung und meldet Hover', async () => {
    const { canvas, canvasEl, layout, activate, hover } = setup();
    canvas.setStyle(style);
    canvas.resize(200, 100);
    canvas.setGraph(graph, forces);
    layout.send([-50, 0, 50, 0], false);
    await nextFrame();
    // Kamera: eingepasst auf die beiden Knoten, Mitte (0, 0), Knoten bei x = 100 ∓ 50·scale.
    const scale = Math.min((200 - 96) / 100, 2);
    const bx = 100 + 50 * scale;

    canvasEl.dispatchEvent(pointer('pointermove', bx, 50));
    expect(hover).toHaveBeenLastCalledWith('b.md');

    canvasEl.dispatchEvent(pointer('pointerdown', bx, 50));
    canvasEl.dispatchEvent(pointer('pointerup', bx, 50));
    expect(activate).toHaveBeenCalledWith('b.md', 'pointerup');

    canvasEl.dispatchEvent(pointer('pointerdown', bx, 50));
    canvasEl.dispatchEvent(pointer('pointermove', bx, 50 + 20 * scale));
    canvasEl.dispatchEvent(pointer('pointerup', bx, 50 + 20 * scale));
    expect(layout.calls).toContain('pin:1:50:20');
    expect(layout.calls.at(-1)).toBe('release:1');
    expect(activate).toHaveBeenCalledTimes(1);
    canvas.destroy();
  });

  it('bedient Zoom und Einpassen per Tastatur', async () => {
    const { canvas, canvasEl, layout, frames } = setup();
    canvas.setStyle(style);
    canvas.resize(200, 100);
    canvas.setGraph(graph, forces);
    layout.send([-50, 0, 50, 0], false);
    await nextFrame();
    const fitted = frames.at(-1)?.camera.scale ?? 0;

    canvasEl.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
    await nextFrame();
    expect(frames.at(-1)?.camera.scale).toBeCloseTo(fitted * 1.25);
    canvasEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await nextFrame();
    expect(frames.at(-1)?.camera.x).toBeGreaterThan(0);
    canvasEl.dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));
    await nextFrame();
    expect(frames.at(-1)?.camera).toEqual({ x: 0, y: 0, scale: fitted });
    canvas.destroy();
  });
});
