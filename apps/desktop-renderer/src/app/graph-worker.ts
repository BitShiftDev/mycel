import { WorkerGraphLayout, type GraphLayout } from '@mycel/core';

/**
 * Startet für eine Graph-Ansicht einen eigenen Layout-Worker; er endet mit der Ansicht
 * (Bauplan 5, P4: Layout im Worker).
 */
export function createGraphLayout(): GraphLayout {
  const worker = new Worker(new URL('../graph.worker', import.meta.url), {
    type: 'module',
    name: 'mycel-graph-layout',
  });
  return new WorkerGraphLayout(worker, () => worker.terminate());
}
