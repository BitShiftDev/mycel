import { t } from '@mycel/i18n';
import {
  afterRenderEffect,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import type { LeafSnapshot } from '@mycel/api-v2';
import { Icon } from '../icons/icon';

/**
 * Streifen neben den Spalten eines Pfads: je Datei ein schmaler Knopf mit senkrechtem Titel. Klicks
 * behandelt die Tab-Gruppe wie die auf Tab-Köpfe, sie findet den Tab über `data-leaf-id`.
 */
@Component({
  selector: 'my-trail-strips',
  imports: [Icon],
  template: `
    @for (leaf of leaves(); track leaf.id) {
      <button
        type="button"
        class="mycel-trail-strip"
        [attr.data-leaf-id]="leaf.id"
        [attr.aria-label]="leaf.title"
      >
        <span [myIcon]="leaf.icon" aria-hidden="true"></span>
        <span class="mycel-trail-strip-title">{{ leaf.title }}</span>
      </button>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'mycel-trail-strips',
    role: 'group',
    '[class.mod-after]': "side() === 'after'",
    '[attr.aria-label]':
      "side() === 'before' ? t('navigation.backInTrail') : t('navigation.forwardInTrail')",
  },
})
export class TrailStrips {
  protected readonly t = t;
  readonly leaves = input.required<readonly LeafSnapshot[]>();
  readonly side = input.required<'before' | 'after'>();

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Passen nicht alle hin, sind die nächsten an den Spalten zu sehen.
    afterRenderEffect(() => {
      this.leaves();
      el.scrollLeft = this.side() === 'before' ? el.scrollWidth : 0;
    });
  }
}
