import { InjectionToken } from '@angular/core';
import type { GraphFrame } from './graph-scene';

/** Zeichnet Bilder der Graph-Ansicht in ein Canvas; in der App mit PixiJS (WebGL). */
export interface GraphRenderer {
  render(frame: GraphFrame): void;
  destroy(): void;
}

export type GraphRendererFactory = (canvas: HTMLCanvasElement) => Promise<GraphRenderer>;

/**
 * Wie die Graph-Ansicht zeichnet. Standard ist PixiJS, als eigener Chunk erst beim ersten Öffnen
 * geladen, damit das Startbundle nicht wächst; Tests setzen eine Attrappe ein.
 */
export const GRAPH_RENDERER_FACTORY = new InjectionToken<GraphRendererFactory>(
  'GRAPH_RENDERER_FACTORY',
  {
    factory: () => async (canvas) => {
      const { createPixiGraphRenderer } = await import('./pixi-graph-renderer');
      return createPixiGraphRenderer(canvas);
    },
  },
);
