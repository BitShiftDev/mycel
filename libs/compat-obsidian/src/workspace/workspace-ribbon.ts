/** Ein Knopf der Ribbon-Leiste, wie Plugins ihn in `leftRibbon.items` lesen. */
export interface RibbonItem {
  id: string;
  title: string;
  hidden: boolean;
  buttonEl: HTMLElement;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `workspace.leftRibbon`. Plugins lesen die Knöpfe, um sie zu
 * ordnen oder zu verstecken (Commander). Reihenfolge und Sichtbarkeit richten sie am DOM aus;
 * gespeichert wird davon in Mycel noch nichts.
 */
export class WorkspaceRibbon {
  /** Die ganze Leiste; Plugins blenden sie aus oder lesen ihre Größe (Auto Hide). */
  readonly containerEl: HTMLElement;

  constructor(readonly ribbonItemsEl: HTMLElement) {
    this.containerEl = ribbonItemsEl.closest<HTMLElement>('.side-dock-ribbon') ?? ribbonItemsEl;
  }

  /** Die Knöpfe in Anzeigereihenfolge; bei jedem Zugriff neu aus dem DOM. */
  get items(): RibbonItem[] {
    return [...this.ribbonItemsEl.children].map((child) => {
      const buttonEl = child as HTMLElement;
      const title = buttonEl.getAttribute('aria-label') ?? '';
      return { id: title, title, hidden: Boolean(buttonEl.hidden), buttonEl };
    });
  }

  /** Meldet Änderungen an Reihenfolge oder Sichtbarkeit; Plugins hängen sich hier ein. */
  onChange(_save?: boolean): void {}
}
