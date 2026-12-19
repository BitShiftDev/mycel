import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { IconRegistry } from '@mycel/api-v2';
import { mycelIconEntries } from '@mycel/icons';
import { VaultSession } from '../session/vault-session';

/** Das eigene Icon-Set für Stellen ohne Vault; entsteht erst beim ersten Bedarf. */
let startPageIcons: IconRegistry | null = null;

/**
 * Zeichnet ein Icon aus der Registry der Workbench in das Element (Bauplan 8.1). Das Element
 * bleibt im Template leer; das `<svg>` setzt die Direktive, damit eigene Icons und solche aus
 * `addIcon()` von Plugins gleich behandelt werden. Fehlende Namen zeigen den Platzhalter. Solange
 * kein Vault offen ist (Startseite), gibt es keine Workbench; dann gilt das eigene Icon-Set.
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
    const icons =
      this.session.workbench()?.icons ?? (startPageIcons ??= new IconRegistry(mycelIconEntries()));
    const svg = icons.createElement(el.ownerDocument, name, { placeholder: true });
    el.replaceChildren(...(svg ? [svg] : []));
  }
}
