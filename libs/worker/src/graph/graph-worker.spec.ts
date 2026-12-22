import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAPH_OPTIONS,
  forcesFromOptions,
  WorkerGraphLayout,
  type MessageEndpoint,
} from '@mycel/core';
import type { GraphData } from '@mycel/core/graph';
import { ForceLayout } from './force-layout';
import { serveGraphLayout, type LayoutScheduler } from './graph-worker';

const forces = forcesFromOptions(DEFAULT_GRAPH_OPTIONS);

function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function node(id: string, degree = 1) {
  return { id, kind: 'note' as const, label: id, target: id, degree };
}

const chain: GraphData = {
  nodes: [node('a'), node('b', 2), node('c')],
  links: [
    { source: 0, target: 1 },
    { source: 1, target: 2 },
  ],
};

function distance(positions: Float32Array, i: number, j: number): number {
  const dx = (positions[i * 2] ?? 0) - (positions[j * 2] ?? 0);
  const dy = (positions[i * 2 + 1] ?? 0) - (positions[j * 2 + 1] ?? 0);
  return Math.hypot(dx, dy);
}

describe('ForceLayout', () => {
  it('legt verbundene Knoten näher zusammen als unverbundene', () => {
    const layout = new ForceLayout({ random: seeded() });
    layout.setGraph(['a', 'b', 'c', 'allein'], [0, 1, 1, 2], forces);
    layout.settle();
    const positions = layout.positions();
    expect(layout.running).toBe(false);
    expect(positions).toHaveLength(8);
    expect(distance(positions, 0, 1)).toBeLessThan(distance(positions, 0, 3));
    expect(Number.isFinite(positions[6])).toBe(true);
  });

  it('behält bekannte Positionen und setzt neue Knoten zu ihren Nachbarn', () => {
    const layout = new ForceLayout({ random: seeded() });
    layout.setGraph(['a', 'b'], [0, 1], forces);
    layout.settle();
    const before = layout.positions();

    layout.setGraph(['b', 'a', 'neu'], [1, 0, 0, 2], forces);
    const after = layout.positions();
    expect(after[0]).toBe(before[2]);
    expect(after[1]).toBe(before[3]);
    // Der neue Knoten startet höchstens um das Zittern versetzt bei „b“.
    expect(distance(after, 0, 2)).toBeLessThan(15);
  });

  it('hält festgehaltene Knoten an ihrer Stelle', () => {
    const layout = new ForceLayout({ random: seeded() });
    layout.setGraph(['a', 'b'], [0, 1], forces);
    layout.pin(0, 100, -50);
    layout.tick(20);
    expect([...layout.positions().slice(0, 2)]).toEqual([100, -50]);
    expect(layout.running).toBe(true);
    layout.release(0);
    layout.settle();
    expect(layout.running).toBe(false);
  });
});

const channels: MessageChannel[] = [];

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
});

/** Zeitgeber ohne echte Zeit: Jeder Häppchen-Lauf ist ein Aufruf von `flush`. */
function manualScheduler() {
  let queued: (() => void) | null = null;
  let time = 0;
  const scheduler: LayoutScheduler = {
    now: () => (time += 5),
    schedule(callback) {
      queued = callback;
      return () => {
        if (queued === callback) queued = null;
      };
    },
  };
  return {
    scheduler,
    pending: () => queued !== null,
    flush() {
      const callback = queued;
      queued = null;
      callback?.();
    },
  };
}

function connect(scheduler: LayoutScheduler) {
  const channel = new MessageChannel();
  channels.push(channel);
  serveGraphLayout(channel.port1 as unknown as MessageEndpoint, {
    scheduler,
    layout: new ForceLayout({ random: seeded() }),
  });
  return new WorkerGraphLayout(channel.port2 as unknown as MessageEndpoint);
}

function nextPositions(layout: WorkerGraphLayout) {
  return new Promise<{ positions: Float32Array; running: boolean }>((resolve) => {
    const stop = layout.onPositions((positions, running) => {
      stop();
      resolve({ positions, running });
    });
  });
}

describe('serveGraphLayout', () => {
  it('schickt sofort Startpositionen und rechnet dann bis zur Ruhe', async () => {
    const time = manualScheduler();
    const layout = connect(time.scheduler);
    const first = nextPositions(layout);
    layout.setGraph(chain, forces);
    expect((await first).positions).toHaveLength(6);
    expect((await first).running).toBe(true);

    let last: { positions: Float32Array; running: boolean } = {
      positions: new Float32Array(),
      running: true,
    };
    const stop = layout.onPositions((positions, running) => (last = { positions, running }));
    for (let i = 0; i < 400 && time.pending(); i++) {
      time.flush();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    stop();
    expect(last.running).toBe(false);
    expect(time.pending()).toBe(false);
  });

  it('rechnet ohne Animation sofort fertig und verwirft Positionen alter Graphen', async () => {
    const time = manualScheduler();
    const layout = connect(time.scheduler);
    const seen: number[] = [];
    layout.onPositions((positions) => seen.push(positions.length));
    layout.setGraph(chain, forces, { animate: false });
    layout.setGraph({ nodes: [node('x', 0)], links: [] }, forces, { animate: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Das Ergebnis des ersten Graphen kam an, als schon der zweite galt.
    expect(seen).toEqual([2]);
    expect(time.pending()).toBe(false);
  });
});
