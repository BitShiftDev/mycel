import { Workbench, Workspace } from '@mycel/api-v2';
import { MemoryVaultAdapter, WorkspaceLayout } from '@mycel/core';
import { workspaceCommandsPlugin } from './workspace-commands-plugin';
import { addSidebarToggles } from './sidebar-toggles';

function setup() {
  const statusBarEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter({}),
    ribbonEl: document.createElement('div'),
    statusBarEl,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const button = (side: 'left' | 'right') =>
    statusBarEl.querySelector<HTMLButtonElement>(`.mycel-sidebar-toggle.mod-${side}`)!;
  return { workbench, workspace, statusBarEl, button };
}

describe('addSidebarToggles', () => {
  it('schaltet die Seitenleisten und zeigt ihren Zustand in Beschriftung und aria-pressed', () => {
    const { workbench, workspace, button } = setup();
    workbench.commands.register({
      id: 'app:toggle-right-sidebar',
      name: 'Rechte Seitenleiste umschalten',
      run: () => workspace.layout.setDockCollapsed('right', !workspace.layout.right.collapsed),
    });
    const toggles = addSidebarToggles(workbench);
    toggles.follow(workspace);

    expect(button('right').getAttribute('aria-pressed')).toBe('false');
    expect(button('right').getAttribute('aria-label')).toBe('Rechte Seitenleiste einblenden');

    button('right').click();

    expect(workspace.layout.right.collapsed).toBe(false);
    expect(button('right').getAttribute('aria-pressed')).toBe('true');
    expect(button('right').getAttribute('aria-label')).toBe('Rechte Seitenleiste ausblenden');
    expect(button('right').dataset['tooltipCommand']).toBe('app:toggle-right-sidebar');
  });

  it('entfernt die Knöpfe beim Entladen', () => {
    const { workbench, statusBarEl } = setup();
    addSidebarToggles(workbench).dispose();
    expect(statusBarEl.querySelector('.mycel-sidebar-toggle')).toBeNull();
  });
});

describe('workspaceCommandsPlugin', () => {
  it('legt die Knöpfe für beide Seitenleisten an', () => {
    const { workbench, statusBarEl } = setup();
    workspaceCommandsPlugin.load({
      workbench,
      disposables: { add: () => undefined },
    } as never);
    expect(statusBarEl.querySelectorAll('.mycel-sidebar-toggle')).toHaveLength(2);
  });
});
