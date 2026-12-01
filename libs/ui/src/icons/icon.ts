import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { VaultSession } from '../session/vault-session';

/**
 * Zeichnet ein Icon aus der Registry der Workbench in das Element (Bauplan 8.1). Das Element
 * bleibt im Template leer; das `<svg>` setzt die Direktive, damit eigene Icons und solche aus
 * `addIcon()` von Plugins gleich behandelt werden. Fehlende Namen zeigen den Platzhalter.
 */
@Directive({ selector: '[myIcon]' })
export class Icon {
  private readonly session = inject(VaultSession);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly myIcon = input.required<string>();

  constructor() {
    effect(() => this.render(this.myIcon()));
  }

  private render(name: string): void {
    const el = this.host.nativeElement;
    const svg = this.session
      .workbench()
      ?.icons.createElement(el.ownerDocument, name, { placeholder: true });
    el.replaceChildren(...(svg ? [svg] : []));
  }
}
