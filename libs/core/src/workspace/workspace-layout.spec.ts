import { describe, expect, it } from 'vitest';
import { LayoutParseError } from './layout-json';
import { EMPTY_VIEW_TYPE, LayoutSplit, LayoutTabs, LayoutWindow } from './layout-nodes';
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

  it('reorders tabs within a group and moves them between groups', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.getLeaf('tab');
    const c = layout.getLeaf('tab');
    const tabs = a!.parent;
    expect(tabs.children.map((leaf) => leaf.id)).toEqual([a!.id, c.id, b.id]);

    // Nach rechts ziehen: Der Index zählt vor dem Herausnehmen.
    layout.moveLeaf(a!, tabs, 3);
    expect(tabs.children.map((leaf) => leaf.id)).toEqual([c.id, b.id, a!.id]);
    expect(tabs.currentLeaf).toBe(a);
    expect(layout.activeLeaf).toBe(a);

    const d = layout.splitLeaf(a!, 'vertical');
    layout.moveLeaf(c, d.parent, 0);
    expect(shape(layout.main)).toBe(`v([${b.id} ${a!.id}] [${c.id} ${d.id}])`);
    expect(c.parent).toBe(d.parent);
    expect(layout.activeLeaf).toBe(c);
  });

  it('gibt einen Tab frei und nimmt ihn wieder auf, ohne ihn zu ersetzen', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.getLeaf('tab');
    const tabs = a!.parent;

    layout.releaseLeaf(b);
    expect(layout.leaves()).toEqual([a]);
    expect(layout.activeLeaf).toBe(a);
    expect(() => layout.releaseLeaf(b)).toThrow();

    layout.adoptLeaf(b, tabs, 0);
    expect(shape(layout.main)).toBe(`v([${b.id} ${a!.id}])`);
    expect(tabs.currentLeaf).toBe(b);
    expect(() => layout.adoptLeaf(b, tabs)).toThrow(/schon im Layout/);
  });

  it('removes the emptied group when its last tab moves away', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!, 'vertical');
    layout.moveLeaf(b, a!.parent);
    expect(shape(layout.main)).toBe(`v([${a!.id} ${b.id}])`);
    expect(layout.findNode(b.parent.id)).toBe(a!.parent);
  });

  it('drops a tab beside a group and shares that group’s space', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.getLeaf('tab');
    const target = a!.parent;

    layout.moveLeafBeside(b, target, 'horizontal', true);
    expect(shape(layout.main)).toBe(`h([${b.id}] [${a!.id}])`);
    expect(b.parent.size).toBe(0.5);
    expect(a!.parent.size).toBe(0.5);
    expect(layout.activeLeaf).toBe(b);

    // Allein in der eigenen Gruppe: nichts zu tun.
    layout.moveLeafBeside(b, b.parent, 'vertical');
    expect(shape(layout.main)).toBe(`h([${b.id}] [${a!.id}])`);
  });

  it('keeps sizes when a split collapses or merges into its parent', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!, 'vertical');
    const c = layout.splitLeaf(b, 'horizontal');
    expect(shape(layout.main)).toBe(`v([${a!.id}] h([${b.id}] [${c.id}]))`);
    const inner = b.parent.parent;
    layout.setSizes(layout.main, [3, 1]);
    expect(inner.size).toBe(0.25);

    layout.detachLeaf(c);
    expect(shape(layout.main)).toBe(`v([${a!.id}] [${b.id}])`);
    expect(b.parent.size).toBe(0.25);
  });

  it('lets the remaining groups fill the space when a resized group goes away', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!, 'vertical');
    const c = layout.splitLeaf(b, 'vertical');
    layout.setSizes(layout.main, [6, 3, 1]);

    layout.moveLeafToWindow(a!);
    expect(layout.main.children.map((child) => child.size)).toEqual([
      expect.closeTo(0.75),
      expect.closeTo(0.25),
    ]);
    layout.detachLeaf(c);
    expect(b.parent.size).toBe(1);
  });

  it('normalizes sizes and rejects a wrong number of them', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    layout.splitLeaf(a!, 'vertical');
    layout.setSizes(layout.main, [300, 0]);
    expect(layout.main.children.map((child) => child.size)).toEqual([
      expect.closeTo(300 / 300.05),
      0.05,
    ]);
    expect(() => layout.setSizes(layout.main, [1])).toThrow(/2 Kinder/);
  });

  it('opens windows, opens content there and removes them with their last tab', () => {
    const { layout, events } = setup();
    const [a] = layout.leaves();
    const popout = layout.getLeaf('window');
    const window = layout.windowOf(popout);

    expect(window).toBeInstanceOf(LayoutWindow);
    expect(layout.floating).toEqual([window]);
    expect(layout.sideOf(popout)).toBe('window');
    expect(layout.leaves()).toContain(popout);

    // Wer im Fenster arbeitet, öffnet dort; der Hauptbereich merkt sich seinen eigenen Tab.
    layout.setActiveLeaf(popout);
    expect(layout.getLeaf('tab').parent).toBe(popout.parent);
    expect(layout.getMostRecentLeaf('main')).toBe(a);

    layout.closeWindow(window!);
    expect(layout.floating).toEqual([]);
    expect(layout.activeLeaf).toBe(a);
    expect(events.filter((event) => event.startsWith('leaf-removed'))).toHaveLength(2);
  });

  it('moves a tab into a new window and keeps one tab in the main area', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const window = layout.moveLeafToWindow(a!, { x: 10, y: 20, width: 640, height: 480 });

    expect(layout.windowOf(a!)).toBe(window);
    expect(layout.leaves(layout.main)).toHaveLength(1);
    expect(layout.leaves(layout.main)[0]).not.toBe(a);

    layout.setWindowBounds(window, { x: 0, y: 0, width: 700, height: 500 });
    expect(window.bounds).toEqual({ x: 0, y: 0, width: 700, height: 500 });

    layout.moveLeaf(a!, layout.leaves(layout.main)[0]!.parent);
    expect(layout.floating).toEqual([]);
  });

  it('round-trips through JSON', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    layout.setViewState(a!, { type: 'markdown', state: { file: 'a.md' } });
    const b = layout.splitLeaf(a!, 'horizontal');
    const explorer = layout.createDockLeaf('left', false);
    layout.setViewState(explorer, { type: 'file-explorer' });
    layout.setPinned(b, true);
    layout.setDockCollapsed('right', false);
    layout.setSizes(b.parent.parent, [2, 1]);
    layout.moveLeafToWindow(layout.getLeaf('tab'), { x: 5, y: 6, width: 700, height: 500 });
    layout.setActiveLeaf(b);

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

    // Unbrauchbare Fenster fallen weg, der Rest des Layouts bleibt.
    const withWindows = WorkspaceLayout.fromJSON({
      version: 1,
      main: { id: 'm', type: 'split', direction: 'vertical', children: [] },
      left: dock('l'),
      right: dock('r'),
      floating: [
        { id: 'w1', type: 'window', width: 0, height: 300, children: [] },
        { id: 'w2', type: 'window', width: 400, height: 300, children: [] },
        {
          id: 'w3',
          type: 'window',
          width: 400,
          height: 300,
          children: [
            {
              id: 't3',
              type: 'tabs',
              current: 0,
              children: [{ id: 'l3', type: 'leaf', view: { type: 'empty' } }],
            },
          ],
        },
      ],
      active: null,
    });
    expect(withWindows.floating.map((window) => window.id)).toEqual(['w3']);
    expect(withWindows.floating[0]?.bounds).toEqual({ width: 400, height: 300 });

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

describe('WorkspaceLayout.replace', () => {
  it('legt alle Tabs neu an, mit neuen IDs und denselben Wurzeln', () => {
    const { layout, events } = setup();
    layout.setViewState(layout.getLeaf(), { type: 'markdown', state: { file: 'A.md' } });
    layout.setViewState(layout.getLeaf('split'), { type: 'markdown', state: { file: 'B.md' } });
    layout.openWindow();
    layout.setDockCollapsed('right', false);
    const saved = layout.toJSON();
    const { main, right } = layout;
    const old = new Set(layout.leaves().map((leaf) => leaf.id));
    layout.setDockCollapsed('right', true);
    events.length = 0;

    layout.replace(saved);

    expect(layout.main).toBe(main);
    expect(right.collapsed).toBe(false);
    expect(layout.leaves().map((leaf) => leaf.view.state?.['file'])).toEqual([
      'A.md',
      'B.md',
      undefined,
    ]);
    expect(layout.leaves().some((leaf) => old.has(leaf.id))).toBe(false);
    expect(layout.floating).toHaveLength(1);
    expect(shape(layout.main).startsWith('v(')).toBe(true);
    expect(layout.activeLeaf?.view.state?.['file']).toBe('A.md');
    expect(events.filter((event) => event.startsWith('leaf-removed'))).toHaveLength(3);
    expect(events.filter((event) => event.startsWith('leaf-added'))).toHaveLength(3);
    // Die neuen Knoten hängen richtig: Schließen räumt sie wie gewohnt auf.
    layout.detachLeaf(layout.leaves()[1]!);
    expect(layout.leaves(layout.main)).toHaveLength(1);
  });

  it('ändert nichts bei kaputtem JSON', () => {
    const { layout } = setup();
    const before = layout.leaves();
    expect(() => layout.replace({ version: 7 })).toThrow(LayoutParseError);
    expect(layout.leaves()).toEqual(before);
  });
});

describe('Pfad', () => {
  /** Drei Tabs in einem Pfad; der letzte ist aktiv. */
  function trail() {
    const { layout } = setup();
    layout.trailsEnabled = true;
    const a = layout.getLeaf();
    const b = layout.leafAfter(a);
    layout.setActiveLeaf(b);
    const c = layout.leafAfter(b);
    layout.setActiveLeaf(c);
    return { layout, a, b, c };
  }

  it('legt den nächsten Tab daneben und in denselben Pfad', () => {
    const { layout, a, b, c } = trail();
    expect(a.parent.children).toEqual([a, b, c]);
    expect(layout.trailOf(b)).toEqual([a, b, c]);
  });

  it('verwendet den Tab rechts wieder und schließt die alte Abzweigung', () => {
    const { layout, a, b, c } = trail();
    expect(layout.leafAfter(a)).toBe(b);
    expect(layout.leaves()).toEqual([a, b]);
    expect(layout.leaves()).not.toContain(c);
  });

  it('lässt angeheftete Tabs offen, sie verlassen nur den Pfad', () => {
    const { layout, a, b, c } = trail();
    layout.setPinned(b, true);
    expect(layout.leafAfter(a)).toBe(c);
    expect(layout.trailOf(a)).toEqual([a, c]);
    expect(layout.leaves()).toContain(b);
    expect(b.trail).toBeNull();
  });

  it('endet, wenn eine Datei von außerhalb kommt', () => {
    const { layout, a, b, c } = trail();
    layout.setPinned(a, true);
    expect(layout.leafOutsideTrail()).toBe(c);
    expect(layout.leaves()).toEqual([a, c]);
    expect([a.trail, c.trail]).toEqual([null, null]);
    expect(layout.leaves()).not.toContain(b);
  });

  it('geht beim Schließen einen Schritt zurück', () => {
    const { layout, a, b, c } = trail();
    layout.getLeaf('tab');
    layout.detachLeaf(c);
    expect(a.parent.currentLeaf).toBe(b);
    layout.setActiveLeaf(a);
    layout.detachLeaf(a);
    expect(b.parent.currentLeaf).toBe(b);
  });

  it('stellt neue Tabs hinter den Pfad', () => {
    const { layout, a, b, c } = trail();
    layout.setActiveLeaf(a);
    const tab = layout.getLeaf('tab');
    expect(a.parent.children).toEqual([a, b, c, tab]);
    expect(tab.trail).toBeNull();
  });

  it('verliert einen Tab, der in eine andere Gruppe zieht', () => {
    const { layout, a, b, c } = trail();
    const other = layout.splitLeaf(c, 'vertical');
    layout.moveLeaf(b, other.parent);
    expect(b.trail).toBeNull();
    expect(layout.trailOf(a)).toEqual([a, c]);
  });

  it('gilt klassisch nicht, bleibt aber gespeichert', () => {
    const { layout, a } = trail();
    layout.trailsEnabled = false;
    expect(layout.trailOf(a)).toEqual([a]);

    const restored = WorkspaceLayout.fromJSON(JSON.parse(JSON.stringify(layout.toJSON())));
    restored.trailsEnabled = true;
    expect(restored.trailOf(restored.leaves()[0]!)).toHaveLength(3);
    layout.replace(layout.toJSON());
    layout.trailsEnabled = true;
    expect(layout.trailOf(layout.leaves()[0]!)).toHaveLength(3);
  });
});

describe('singlePane', () => {
  it('keeps one tab group in the main area on phones', () => {
    const { layout } = setup();
    const [a] = layout.leaves();
    const b = layout.splitLeaf(a!);
    layout.setActiveLeaf(layout.createLeafInTabs(b.parent));
    const popout = layout.openWindow();

    const json = JSON.parse(JSON.stringify(layout.toJSON())) as unknown;
    const phone = WorkspaceLayout.fromJSON(json, { singlePane: true });
    expect(shape(phone.main)).toBe(
      `v([${layout
        .leaves()
        .map((leaf) => leaf.id)
        .join(' ')}])`,
    );
    expect(phone.floating).toEqual([]);
    expect(phone.getLeafById(popout.id)).not.toBeNull();
    expect(phone.main.children[0]).toMatchObject({ currentLeaf: phone.activeLeaf });

    const created = [
      phone.getLeaf('split'),
      phone.getLeaf('window'),
      phone.splitLeaf(phone.activeLeaf!),
    ];
    expect(phone.main.children).toHaveLength(1);
    expect(phone.leaves(phone.main)).toEqual(expect.arrayContaining(created));
    expect(() => phone.moveLeafToWindow(created[0]!)).toThrow();

    phone.replace(json);
    expect(phone.main.children).toHaveLength(1);
    expect(phone.leaves()).toHaveLength(4);
  });
});
