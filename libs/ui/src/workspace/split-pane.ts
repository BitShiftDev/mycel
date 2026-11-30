import { Component, input, ViewEncapsulation } from '@angular/core';
import type { SplitSnapshot } from '@mycel/api-v2';
import { TabGroup } from './tab-group';

/**
 * Eine Teilung im Hauptbereich; zeichnet sich für verschachtelte Teilungen selbst. `mod-vertical`
 * stellt die Kinder nebeneinander, `mod-horizontal` übereinander, wie die Richtung im Layout.
 */
@Component({
  selector: 'my-split-pane',
  imports: [TabGroup],
  template: `
    @for (child of split().children; track child.id) {
      @if (child.kind === 'tabs') {
        <my-tab-group [group]="child" />
      } @else {
        <my-split-pane [split]="child" />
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

    .workspace-split.mod-vertical > * + * {
      border-left: 1px solid var(--background-modifier-border);
    }

    .workspace-split.mod-horizontal > * + * {
      border-top: 1px solid var(--background-modifier-border);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-split',
    '[class.mod-vertical]': "split().direction === 'vertical'",
    '[class.mod-horizontal]': "split().direction === 'horizontal'",
  },
})
export class SplitPane {
  readonly split = input.required<SplitSnapshot>();
}
