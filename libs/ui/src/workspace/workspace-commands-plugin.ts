import { t } from '@mycel/i18n';
import type { Workspace, WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { isAloneInWindow, neighbourLeaf } from './leaf-actions';
import { addSidebarToggles, type SidebarToggles } from './sidebar-toggles';

/**
 * Befehle für Tabs, Teilungen und Seitenleisten (Bauplan 5, P1): dieselben Aktionen wie im
 * Kontextmenü der Tab-Leiste, für Befehlspalette und Hotkeys (P2) und für Plugins über
 * `app.commands.executeCommandById`. Die IDs folgen den Namen, die Plugins dafür verwenden.
 * Tab-Befehle wirken auf den aktiven Tab.
 */
export const workspaceCommandsPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let sidebarToggles: SidebarToggles | null = null;
  const active = (): WorkspaceLeaf | null => workspace?.activeLeaf ?? null;
  const canSplit = () => active() !== null && workspace?.layout.singlePane === false;
  /** Strg+W aus der Seitenleiste meint den Tab daneben, nicht Dateibaum oder Gliederung. */
  const closable = (): WorkspaceLeaf | null => {
    const leaf = active();
    const side = leaf && workspace?.layout.sideOf(leaf.model);
    const isDocked = side === 'left' || side === 'right';
    return isDocked ? (workspace?.getMostRecentContentLeaf() ?? null) : leaf;
  };
  const report = (error: unknown) => console.error('Befehl fehlgeschlagen:', error);

  return {
    id: 'workspace-commands',
    load({ workbench, disposables }) {
      workspace = null;
      const commands = workbench.commands;
      disposables.add(
        commands.register({
          id: 'workspace:split-vertical',
          name: t('menu.splitRight'),
          icon: 'columns-2',
          isEnabled: () => canSplit(),
          run: () => {
            const leaf = active();
            if (leaf) void workspace?.splitLeaf(leaf, 'vertical').catch(report);
          },
        }),
      );
      disposables.add(
        commands.register({
          id: 'workspace:split-horizontal',
          name: t('menu.splitDown'),
          icon: 'rows-2',
          isEnabled: () => canSplit(),
          run: () => {
            const leaf = active();
            if (leaf) void workspace?.splitLeaf(leaf, 'horizontal').catch(report);
          },
        }),
      );
      disposables.add(
        commands.register({
          id: 'workspace:move-to-new-window',
          name: t('commands.moveTabToWindow'),
          icon: 'external-link',
          isEnabled: () => {
            const leaf = active();
            return (
              canSplit() && workspace !== null && leaf !== null && !isAloneInWindow(workspace, leaf)
            );
          },
          run: () => {
            const leaf = active();
            if (leaf) workspace?.moveLeafToWindow(leaf);
          },
        }),
      );
      disposables.add(
        commands.register({
          id: 'workspace:toggle-pin',
          name: t('commands.togglePin'),
          icon: 'pin',
          isEnabled: () => active() !== null,
          run: () => {
            const leaf = active();
            leaf?.setPinned(leaf.model.view.pinned !== true);
          },
        }),
      );
      disposables.add(
        commands.register({
          id: 'workspace:close',
          name: t('commands.closeTab'),
          icon: 'x',
          hotkeys: [{ modifiers: ['Mod'], key: 'W' }],
          isEnabled: () => closable() !== null,
          run: () => closable()?.detach(),
        }),
      );
      // Strg+Tab und Strg+Umschalt+Tab wie in Browsern und Editoren. Die Tab-Taste allein bleibt
      // dem Editor (Einrücken); `Ctrl` wird unter macOS nicht zu ⌘, dort gilt ⌃+Tab wie üblich.
      for (const [id, name, step, shift] of [
        ['workspace:next-tab', t('commands.nextTab'), 1, false],
        ['workspace:previous-tab', t('commands.previousTab'), -1, true],
      ] as const) {
        disposables.add(
          commands.register({
            id,
            name,
            icon: step === 1 ? 'arrow-right' : 'arrow-left',
            hotkeys: [{ modifiers: shift ? ['Ctrl', 'Shift'] : ['Ctrl'], key: 'Tab' }],
            isEnabled: () => {
              const leaf = active();
              return (
                workspace !== null && leaf !== null && neighbourLeaf(workspace, leaf, step) !== null
              );
            },
            run: () => {
              const leaf = active();
              const target = workspace && leaf ? neighbourLeaf(workspace, leaf, step) : null;
              if (target) workspace?.setActiveLeaf(target);
            },
          }),
        );
      }
      for (const side of ['left', 'right'] as const) {
        disposables.add(
          commands.register({
            id: `app:toggle-${side}-sidebar`,
            name:
              side === 'left' ? t('commands.toggleLeftSidebar') : t('commands.toggleRightSidebar'),
            icon: side === 'left' ? 'panel-left' : 'panel-right',
            isEnabled: () => workspace !== null,
            run: () => {
              const layout = workspace?.layout;
              if (layout) layout.setDockCollapsed(side, !layout[side].collapsed);
            },
          }),
        );
      }
      // Beide Seitenleisten sind auch ohne Befehl erreichbar; die rechte ist anfangs zu und wäre
      // sonst unauffindbar (Bauplan 9.1, Punkt 3, Befund 2).
      sidebarToggles = addSidebarToggles(workbench);
      disposables.add(sidebarToggles);
      disposables.add({ dispose: () => (workspace = null) });
    },
    onLayoutReady(current) {
      workspace = current;
      sidebarToggles?.follow(current);
    },
  };
})();
