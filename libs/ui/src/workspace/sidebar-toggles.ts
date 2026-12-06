import type { Disposable, Workbench, Workspace } from '@mycel/api-v2';

export interface SidebarToggles extends Disposable {
  /** Hält Zustand und Beschriftung der Knöpfe aktuell und schaltet über das Layout des Workspace. */
  follow(workspace: Workspace): void;
}

const SIDES = [
  {
    side: 'left',
    icon: 'panel-left',
    label: 'Linke Seitenleiste',
    command: 'app:toggle-left-sidebar',
  },
  {
    side: 'right',
    icon: 'panel-right',
    label: 'Rechte Seitenleiste',
    command: 'app:toggle-right-sidebar',
  },
] as const;

/**
 * Knöpfe in den Ecken der Statusleiste, die die Seitenleisten ein- und ausblenden. Die Statusleiste
 * liegt außerhalb der Tab-Leisten und der Fensterknöpfe, steht also immer am selben Ort, egal wie
 * Teilungen und Popouts stehen. Die Befehle `app:toggle-*-sidebar` bleiben der Weg per Tastatur;
 * der Tooltip nennt ihr Kürzel (`data-tooltip-command`).
 */
export function addSidebarToggles(workbench: Workbench): SidebarToggles {
  const document = workbench.document;
  const buttons = SIDES.map(({ side, icon, label, command }) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `status-bar-item mod-clickable mycel-sidebar-toggle mod-${side}`;
    el.setAttribute('aria-label', `${label} umschalten`);
    el.dataset['tooltipCommand'] = command;
    el.dataset['tooltipPosition'] = 'top';
    el.addEventListener('pointerdown', (event) => event.preventDefault());
    el.addEventListener('click', () => workbench.commands.execute(command));
    const svg = workbench.icons.createElement(document, icon);
    if (svg) el.append(svg);
    return { el, side };
  });
  const disposables = buttons.map(({ el }) => workbench.addStatusBarItem(el));
  let stopFollowing: (() => void) | null = null;

  const update = (workspace: Workspace) => {
    for (const { el, side } of buttons) {
      const label = SIDES.find((entry) => entry.side === side)?.label ?? '';
      const open = !workspace.layout[side].collapsed;
      el.setAttribute('aria-label', `${label} ${open ? 'ausblenden' : 'einblenden'}`);
      el.setAttribute('aria-pressed', String(open));
    }
  };

  return {
    follow(workspace) {
      stopFollowing?.();
      update(workspace);
      stopFollowing = workspace.on((event) => {
        if (event.type === 'layout-change') update(workspace);
      });
    },
    dispose() {
      stopFollowing?.();
      stopFollowing = null;
      for (const disposable of disposables) disposable.dispose();
    },
  };
}
