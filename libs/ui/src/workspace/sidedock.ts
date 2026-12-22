import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import type { DockSnapshot } from '@mycel/api-v2';
import { ActiveDesign } from '../appearance/active-design';
import { Navigation } from '../navigation/navigation';
import { VaultSession } from '../session/vault-session';
import { SplitPane } from './split-pane';
import { startSplitResize } from './split-resize';
import { TabGroup } from './tab-group';
import { VaultProfile } from '../vault-switcher/vault-profile';

/**
 * Eine Seitenleiste: Tab-Gruppen übereinander, Breite per Ziehgriff an der Innenkante. Klassen
 * `mod-sidedock`, `mod-left-split`/`mod-right-split` wie in der Theme-Doku (Bauplan 6.3).
 */
@Component({
  selector: 'my-sidedock',
  imports: [Navigation, TabGroup, SplitPane, VaultProfile],
  template: `
    @if (showNavigation()) {
      <my-navigation />
    }
    @for (child of dock().children; track child.id; let index = $index, last = $last) {
      @if (child.kind === 'tabs') {
        <my-tab-group [group]="child" />
      } @else {
        <my-split-pane [split]="child" />
      }
      @if (!last) {
        <div
          class="workspace-leaf-resize-handle"
          aria-hidden="true"
          (pointerdown)="startGroupResize($event, index)"
        ></div>
      }
    }
    @if (dock().side === 'left' && !showNavigation()) {
      <my-vault-profile />
    }
    <div
      class="workspace-leaf-resize-handle mod-dock-edge"
      aria-hidden="true"
      (pointerdown)="startResize($event)"
    ></div>
  `,
  styles: `
    .workspace-split.mod-sidedock {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 0 0 auto;
      min-width: 0;
      background: var(--background-secondary);
    }

    .workspace-split.mod-sidedock.is-sidedock-collapsed {
      display: none;
    }

    /* Griff an der Innenkante für die Breite; die Griffe zwischen Gruppen kommen aus SplitPane. */
    .workspace-split.mod-sidedock > .workspace-leaf-resize-handle.mod-dock-edge {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 6px;
      background: none;
      cursor: col-resize;
    }

    .workspace-split.mod-sidedock > .workspace-leaf-resize-handle.mod-dock-edge::after {
      content: none;
    }

    .mod-left-split > .workspace-leaf-resize-handle.mod-dock-edge {
      right: -3px;
    }

    .mod-right-split > .workspace-leaf-resize-handle.mod-dock-edge {
      left: -3px;
    }

    .workspace-split.mod-sidedock > .workspace-leaf-resize-handle.mod-dock-edge:hover {
      background: var(--interactive-accent);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-split mod-horizontal mod-sidedock',
    '[class.mod-left-split]': "dock().side === 'left'",
    '[class.mod-right-split]': "dock().side === 'right'",
    '[class.is-sidedock-collapsed]': 'dock().collapsed',
    '[style.width.px]': 'dock().size',
  },
})
export class Sidedock {
  private readonly session = inject(VaultSession);
  private readonly design = inject(ActiveDesign);

  readonly dock = input.required<DockSnapshot>();

  /** Die neue Oberfläche hat den Vault oben in der Navigation statt in der Fußzeile. */
  protected readonly showNavigation = computed(
    () => this.dock().side === 'left' && this.design.isNew(),
  );

  /** Griff zwischen zwei übereinanderliegenden Gruppen der Seitenleiste. */
  protected startGroupResize(event: PointerEvent, index: number): void {
    const workspace = this.session.workspace();
    if (workspace) startSplitResize(event, workspace, this.dock().id, 'horizontal', index);
  }

  /** Breite folgt dem Zeiger, bis er losgelassen wird; das Layout begrenzt sie. */
  protected startResize(event: PointerEvent): void {
    const layout = this.session.workspace()?.layout;
    const handle = event.target;
    if (!layout || !(handle instanceof HTMLElement)) return;
    event.preventDefault();
    const { side, size } = this.dock();
    const startX = event.clientX;
    handle.setPointerCapture(event.pointerId);

    const move = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      layout.setDockSize(side, side === 'left' ? size + delta : size - delta);
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }
}
