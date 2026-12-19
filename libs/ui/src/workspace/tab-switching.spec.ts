import { Workbench, Workspace } from '@mycel/api-v2';
import { MemoryVaultAdapter, WorkspaceLayout } from '@mycel/core';
import { neighbourLeaf } from './leaf-actions';
import { workspaceCommandsPlugin } from './workspace-commands-plugin';

function setup(isMac = false) {
  const workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter({}),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  workspaceCommandsPlugin.load({
    workbench,
    disposables: { add: () => undefined },
  } as never);
  workspaceCommandsPlugin.onLayoutReady?.(workspace as never);
  /** Drei Tabs in einer Gruppe; der letzte ist aktiv. */
  const first = workspace.getLeaf('tab');
  const second = workspace.getLeaf('tab');
  const third = workspace.getLeaf('tab');
  workspace.setActiveLeaf(third);
  const press = (init: KeyboardEventInit) =>
    workbench.keymap.handleKeydown(new KeyboardEvent('keydown', { key: 'Tab', ...init }));
  return { workbench, workspace, first, second, third, press };
}

describe('neighbourLeaf', () => {
  it('geht in der Tab-Gruppe vor und zurück und springt am Ende um', () => {
    const { workspace, first, second, third } = setup();
    const ids = (leaf: typeof first) => leaf.model.id;
    const tabs = third.model.parent.children.map((model) => model.id);
    expect(tabs).toEqual(expect.arrayContaining([first, second, third].map(ids)));

    const last = workspace.getLeafById(tabs[tabs.length - 1]!)!;
    const firstTab = workspace.getLeafById(tabs[0]!)!;
    expect(neighbourLeaf(workspace, last, 1)).toBe(firstTab);
    expect(neighbourLeaf(workspace, firstTab, -1)).toBe(last);
  });

  it('findet bei nur einem Tab keinen Nachbarn', () => {
    const workspace = new Workspace({
      document,
      layout: WorkspaceLayout.create(),
      views: new Workbench({
        document,
        vault: new MemoryVaultAdapter({}),
        ribbonEl: document.createElement('div'),
        statusBarEl: document.createElement('div'),
      }).views,
    });
    const only = workspace.getLeaf(false);
    expect(neighbourLeaf(workspace, only, 1)).toBeNull();
  });
});

describe('Tabwechsel mit Strg+Tab', () => {
  it('Strg+Tab wechselt zum nächsten, Strg+Umschalt+Tab zum vorigen Tab', () => {
    const { workspace, press } = setup();
    const order = workspace.layout.activeLeaf!.parent.children;
    const n = order.length;
    const activeIndex = () => order.indexOf(workspace.layout.activeLeaf!);
    const start = activeIndex();
    expect(n).toBeGreaterThanOrEqual(3);

    expect(press({ ctrlKey: true })).toBe(true);
    expect(activeIndex()).toBe((start + 1) % n);

    expect(press({ ctrlKey: true, shiftKey: true })).toBe(true);
    expect(activeIndex()).toBe(start);
    expect(press({ ctrlKey: true, shiftKey: true })).toBe(true);
    expect(activeIndex()).toBe((start - 1 + n) % n);
  });

  it('lässt die Tab-Taste allein und Umschalt+Tab dem Editor', () => {
    const { workspace, press } = setup();
    const before = workspace.layout.activeLeaf;
    expect(press({})).toBe(false);
    expect(press({ shiftKey: true })).toBe(false);
    expect(workspace.layout.activeLeaf).toBe(before);
  });

  it('gilt unter macOS mit Ctrl, nicht mit Cmd', () => {
    const { workspace, press } = setup(true);
    const before = workspace.layout.activeLeaf;
    expect(press({ metaKey: true })).toBe(false);
    expect(workspace.layout.activeLeaf).toBe(before);
    expect(press({ ctrlKey: true })).toBe(true);
    expect(workspace.layout.activeLeaf).not.toBe(before);
  });
});
