import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { VaultSession } from '../session/vault-session';

/**
 * Hängt die Tab-Elemente des Workspace in ein leeres Element der Shell.
 *
 * Die Tabs (`.workspace-leaf`) sind reines DOM aus API v2; Angular rendert nie hinein (Bauplan
 * 4.1, Regel 3). Die Direktive verschiebt nur, was nicht schon an der richtigen Stelle steht:
 * Jedes Umhängen setzt Fokus, Auswahl und eingebettete Frames einer View zurück.
 *
 * Das Element darf in einem anderen Dokument liegen als das Hauptfenster, etwa in einem Popout;
 * der Browser übernimmt die Tabs dann beim Einfügen in dieses Dokument.
 */
@Directive({ selector: '[myLeafSlot]' })
export class LeafSlot {
  private readonly session = inject(VaultSession);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** IDs der Tabs in Anzeigereihenfolge. */
  readonly myLeafSlot = input.required<readonly string[]>();

  constructor() {
    effect(() => this.placeLeaves(this.myLeafSlot()));
  }

  private placeLeaves(ids: readonly string[]): void {
    const workspace = this.session.workspace();
    const el = this.host.nativeElement;
    const leaves = ids
      .map((id) => workspace?.getLeafById(id)?.containerEl)
      .filter((leaf): leaf is HTMLElement => leaf !== undefined);

    leaves.forEach((leaf, index) => {
      const occupant = el.children.item(index);
      if (occupant !== leaf) el.insertBefore(leaf, occupant);
    });
    while (el.children.length > leaves.length) el.lastElementChild?.remove();
    // Ein Tab kann in ein Popout gewandert sein; seine View muss das neue Dokument kennen.
    for (const id of ids) workspace?.getLeafById(id)?.syncDocument();
  }
}
