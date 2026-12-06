import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { placeElements } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';

/**
 * Hängt die Köpfe der Tabs in die Tab-Leiste. Wie die Tabs selbst sind sie reines DOM aus API v2
 * (Bauplan 4.1, Regel 3); was ein Plugin zusätzlich in die Leiste gesetzt hat, bleibt stehen.
 */
@Directive({ selector: '[myTabHeaderSlot]' })
export class TabHeaderSlot {
  private readonly session = inject(VaultSession);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** IDs der Tabs in Anzeigereihenfolge. */
  readonly myTabHeaderSlot = input.required<readonly string[]>();

  constructor() {
    effect(() => {
      const workspace = this.session.workspace();
      const headers = this.myTabHeaderSlot()
        .map((id) => workspace?.getLeafById(id)?.tabHeader.el)
        .filter((header): header is HTMLElement => header !== undefined);
      placeElements(this.host.nativeElement, headers, (el) =>
        el.classList.contains('workspace-tab-header'),
      );
    });
  }
}
