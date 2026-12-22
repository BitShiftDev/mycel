import { WorkspaceLayout } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { layoutFromPlugin } from './layout-import';

function current() {
  const layout = WorkspaceLayout.create();
  layout.createDockLeaf('left', false);
  return layout.toJSON();
}

describe('layoutFromPlugin', () => {
  it('lässt Mycels eigene Form unverändert', () => {
    const json = current();
    expect(WorkspaceLayout.fromJSON(layoutFromPlugin(json, json)).toJSON()).toEqual(json);
  });

  it('nimmt einen Hauptbereich in der Form von ViewState an (Homepage)', () => {
    const json = current();
    const main = {
      id: 'm',
      type: 'split',
      direction: 'vertical',
      children: [
        {
          id: 't',
          type: 'tabs',
          children: [{ id: 'l', type: 'leaf', state: { type: 'empty', state: {}, title: 'Neu' } }],
        },
      ],
    };
    const layout = WorkspaceLayout.fromJSON(layoutFromPlugin({ ...json, main, active: 'l' }, json));
    expect(layout.leaves(layout.main).map((leaf) => leaf.view)).toEqual([
      { type: 'empty', state: {} },
    ]);
    expect(layout.activeLeaf?.id).toBe('l');
    expect(layout.leaves(layout.left)).toHaveLength(1);
  });

  it('ergänzt IDs und Tab-Gruppen, übernimmt Breite und Fenster', () => {
    const json = current();
    const leaf = { type: 'leaf', state: { type: 'markdown' }, pinned: true };
    const layout = WorkspaceLayout.fromJSON(
      layoutFromPlugin(
        {
          main: { type: 'split', direction: 'horizontal', children: [leaf, leaf] },
          right: { type: 'split', width: 321, collapsed: true, children: [leaf] },
          floating: { children: [{ type: 'window', width: 640, height: 480, children: [leaf] }] },
        },
        json,
      ),
    );
    expect(layout.main.direction).toBe('horizontal');
    expect(layout.main.children).toHaveLength(2);
    expect(layout.leaves(layout.main)[0]?.view).toEqual({ type: 'markdown', pinned: true });
    expect(layout.right).toMatchObject({ size: 321, collapsed: true });
    expect(layout.leaves(layout.left)).toHaveLength(1);
    expect(layout.floating[0]?.bounds).toMatchObject({ width: 640, height: 480 });
  });

  it('lehnt ab, was keinen Hauptbereich hat', () => {
    expect(() => layoutFromPlugin(null, current())).toThrow('main');
    expect(() => layoutFromPlugin({ main: 'nein' }, current())).toThrow('main');
  });
});
