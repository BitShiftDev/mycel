import { Component, inject, input, ViewEncapsulation } from '@angular/core';
import type { SplitSnapshot } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';
import { startSplitResize } from './split-resize';
import { TabGroup } from './tab-group';

/**
 * Eine Teilung im Hauptbereich oder in einem Popout; zeichnet sich für verschachtelte Teilungen
 * selbst. `mod-vertical` stellt die Kinder nebeneinander, `mod-horizontal` übereinander, wie die
 * Richtung im Layout. Zwischen den Kindern sitzt je ein Trenngriff (Bauplan 5, P1: Splits).
 */
@Component({
  selector: 'my-split-pane',
  imports: [TabGroup],
  template: `
    @for (child of split().children; track child.id; let index = $index, last = $last) {
      @if (child.kind === 'tabs') {
        <my-tab-group [group]="child" />
      } @else {
        <my-split-pane [split]="child" />
      }
      @if (!last) {
        <div
          class="workspace-leaf-resize-handle"
          aria-hidden="true"
          (pointerdown)="startResize($event, index)"
        ></div>
      }
    }
  `,
  styles: `
    .workspace-split {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }

    .workspace-split.mod-horizontal {
      flex-direction: column;
    }

    /*
     * Trenngriff: 1 px breit, beim Zeigen 7 px greifbar. Zwischen den Flächen liegt schon der
     * Abstand, deshalb zeigt er sich erst beim Überfahren und Ziehen (Bauplan 9.1, Punkt 2).
     */
    .workspace-split > .workspace-leaf-resize-handle {
      position: relative;
      z-index: 1;
      flex: 0 0 1px;
      background: transparent;
    }

    .workspace-split > .workspace-leaf-resize-handle::after {
      content: '';
      position: absolute;
      inset: 0 -3px;
    }

    .workspace-split.mod-vertical > .workspace-leaf-resize-handle {
      cursor: col-resize;
    }

    .workspace-split.mod-horizontal > .workspace-leaf-resize-handle {
      cursor: row-resize;
    }

    .workspace-split.mod-horizontal > .workspace-leaf-resize-handle::after {
      inset: -3px 0;
    }

    .workspace-split > .workspace-leaf-resize-handle:hover,
    .workspace-split > .workspace-leaf-resize-handle.is-dragging {
      background: var(--interactive-accent);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-split',
    '[class.mod-vertical]': "split().direction === 'vertical'",
    '[class.mod-horizontal]': "split().direction === 'horizontal'",
    '[style.flex-grow]': 'split().size',
  },
})
export class SplitPane {
  private readonly session = inject(VaultSession);

  readonly split = input.required<SplitSnapshot>();

  protected startResize(event: PointerEvent, index: number): void {
    const workspace = this.session.workspace();
    const { id, direction } = this.split();
    if (workspace) startSplitResize(event, workspace, id, direction, index);
  }
}
