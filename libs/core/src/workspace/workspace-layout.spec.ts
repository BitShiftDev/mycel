import { describe, expect, it } from 'vitest';
import { LayoutParseError } from './layout-json';
import { EMPTY_VIEW_TYPE, LayoutSplit, LayoutTabs } from './layout-nodes';
import { WorkspaceLayout, type LayoutEvent } from './workspace-layout';

/** Layout mit lesbaren, fortlaufenden IDs und mitgeschriebenen Ereignissen. */
function setup() {
  let next = 1;
  const layout = WorkspaceLayout.create({ createId: () => `n${next++}` });
  const events: string[] = [];
  layout.on((event: LayoutEvent) => {
    if (event.type === 'changed') return;
    events.push(`${event.type} ${event.leaf?.id ?? '-'}`);
  });
  return { layout, events };
}

/** Kurzform des Hauptbereichs: Teilungen als `v(…)`/`h(…)`, Tab-Gruppen als `[a b]`. */
function shape(node: LayoutSplit | LayoutTabs): string {
  if (node instanceof LayoutTabs) return `[${node.children.map((leaf) => leaf.id).join(' ')}]`;
  return `${node.direction[0]}(${node.children.map(shape).join(' ')})`;
}

describe('WorkspaceLayout', () => {
  it('starts with one empty, active leaf in the main area', () => {
    const { layout } = setup();
    const [leaf] = layout.leaves();

    expect(layout.leaves()).toHaveLength(1);
    expect(leaf?.view).toEqual({ type: EMPTY_VIEW_TYPE });
    expect(layout.activeLeaf).toBe(leaf);
    expect(layout.sideOf(leaf!)).toBe('main');
    expect(layout.left.collapsed).toBe(false);
    expect(layout.right.collapsed).toBe(true);
  });

  it('reuses the recent leaf unless it is pinned or a new tab is requested', () => {
    const { layout } = setup();
    const first = layout.getLeaf(false);
    expect(layout.getLeaf()).toBe(first);

    const tab = layout.getLeaf('tab');
    expect(tab).not.toBe(first);
    expect(tab.parent).toBe(first.parent);
    // Ein neuer Tab erscheint, wird aber erst beim Aktivieren sichtbar.
    expect(first.parent.currentLeaf).toBe(first);

    layout.setPinned(first, true);
    const fresh = layout.getLeaf(false);
    expect(fresh).not.toBe(first);
    expect(first.parent.children.indexOf(fresh)).toBe(1);
  });

  it('splits next to a leaf and nests splits of the other direction', () => {
    const { layout } = setup();
    const [a] = layout.leaves();

    const b = layout.splitLeaf(a!, 'vertical');
    expect(shape(layout.main)).toBe(`v([${a!.id}] [${b.id}])`);

    const c = layout.splitLeaf(b, 'horizontal');
    expect(shape(layout.main)).toBe(`v([${a!.id}] h([${b.id}] [${c.id}]))`);

    const d = layout.splitLeaf(a!, 'vertical', true);
    expect(shape(layout.main)).toBe(`v([${d.id}] [${a!.id}] h([${b.id}] [${c.id}]))`);
  });

  it('turns a single-child root into the requested direction instead of nesting', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!, 'horizontal');

    expect(shape(layout.main)).toBe(`h([${a!.id}] [${b.id}])`);
  });

  it('cleans up empty groups and single-child splits when leaves close', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!, 'vertical');
    const c = layout.splitLeaf(b, 'horizontal');

    layout.detachLeaf(c);
    expect(shape(layout.main)).toBe(`v([${a!.id}] [${b.id}])`);

    layout.detachLeaf(b);
    expect(shape(layout.main)).toBe(`v([${a!.id}])`);
  });

  it('always keeps one leaf in the main area', () => {
    const { layout, events } = setup();
    const [a] = layout.leaves();

    layout.detachLeaf(a!);

    const [replacement] = layout.leaves(layout.main);
    expect(replacement).toBeDefined();
    expect(replacement).not.toBe(a);
    expect(layout.activeLeaf).toBe(replacement);
    expect(events).toEqual([
      `leaf-removed ${a!.id}`,
      `leaf-added ${replacement!.id}`,
      `active-leaf-changed ${replacement!.id}`,
    ]);
  });

  it('activates the neighbouring tab after closing the active one', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.getLeaf('tab');
    const c = layout.getLeaf('tab');
    layout.setActiveLeaf(c);
    layout.setActiveLeaf(b);

    layout.detachLeaf(b);

    expect(layout.activeLeaf).toBe(c);
    expect(a!.parent.currentLeaf).toBe(c);
  });

  it('remembers the most recent main leaf while a sidebar leaf is active', () => {
    const { layout } = setup();
    const [note] = layout.leaves();
    const explorer = layout.createDockLeaf('left', false);

    layout.setActiveLeaf(note!);
    layout.setActiveLeaf(explorer);

    expect(layout.activeLeaf).toBe(explorer);
    expect(layout.sideOf(explorer)).toBe('left');
    expect(layout.getMostRecentLeaf()).toBe(note);
    expect(layout.getLeaf()).toBe(note);
  });

  it('stacks dock leaves as tabs or as separate groups', () => {
    const { layout } = setup();
    const a = layout.createDockLeaf('right', false);
    const b = layout.createDockLeaf('right', false);
    const c = layout.createDockLeaf('right', true);

    expect(b.parent).toBe(a.parent);
    expect(c.parent).not.toBe(a.parent);
    expect(layout.right.children).toHaveLength(2);
  });

  it('clamps dock sizes', () => {
    const { layout } = setup();
    layout.setDockSize('left', 20);
    expect(layout.left.size).toBe(160);
    layout.setDockSize('left', 412.6);
    expect(layout.left.size).toBe(413);
  });

  it('round-trips through JSON', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    layout.setViewState(a!, { type: 'markdown', state: { file: 'a.md' } });
    const b = layout.splitLeaf(a!, 'horizontal');
    const explorer = layout.createDockLeaf('left', false);
    layout.setViewState(explorer, { type: 'file-explorer' });
    layout.setPinned(b, true);
    layout.setActiveLeaf(b);
    layout.setDockCollapsed('right', false);

    const json = JSON.parse(JSON.stringify(layout));
    const restored = WorkspaceLayout.fromJSON(json);

    expect(restored.toJSON()).toEqual(layout.toJSON());
    expect(restored.activeLeaf?.id).toBe(b.id);
    expect(restored.getLeafById(a!.id)?.view.state).toEqual({ file: 'a.md' });
  });

  it('rejects broken JSON and drops empty tab groups', () => {
    expect(() => WorkspaceLayout.fromJSON(null)).toThrow(LayoutParseError);
    expect(() => WorkspaceLayout.fromJSON({ version: 2 })).toThrow(/Version 2/);

    const dock = (id: string) => ({ id, type: 'dock', collapsed: false, size: 250, children: [] });
    const restored = WorkspaceLayout.fromJSON({
      version: 1,
      main: {
        id: 'm',
        type: 'split',
        direction: 'vertical',
        children: [{ id: 't', type: 'tabs', current: 0, children: [] }],
      },
      left: dock('l'),
      right: dock('r'),
      active: 'gibt-es-nicht',
    });
    // Ohne Tabs im Hauptbereich legt das Layout einen leeren an.
    expect(restored.leaves()).toHaveLength(1);
    expect(restored.activeLeaf).toBe(restored.leaves()[0]);

    expect(() =>
      WorkspaceLayout.fromJSON({
        version: 1,
        main: { id: 'x', type: 'split', direction: 'vertical', children: [] },
        left: dock('x'),
        right: dock('r'),
        active: null,
      }),
    ).toThrow(/doppelt/);
  });
});
