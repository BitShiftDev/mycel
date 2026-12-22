import type { Disposable } from '@mycel/api-v2';
import { setIcon } from '../api/icons';
import { createElement } from '../dom/create-element';

/** Ein Knopf der Ribbon-Leiste, wie Plugins ihn in `leftRibbon.items` lesen. */
export interface RibbonItem {
  id: string;
  title: string;
  hidden: boolean;
  buttonEl: HTMLElement;
}

/** Nimmt einen Knopf in die Leiste auf; `Workbench` in der App. */
export interface RibbonHost {
  addRibbonItem(el: HTMLElement): Disposable;
}

/** Ein Knopf für die Ribbon-Leiste, wie ihn auch `Plugin.addRibbonIcon` anlegt. */
export function createRibbonButton(
  document: Document,
  icon: string,
  title: string,
  callback: (evt: MouseEvent) => unknown,
): HTMLElement {
  const el = createElement(document, 'div', {
    cls: 'side-dock-ribbon-action clickable-icon',
    attr: { 'aria-label': title, 'data-tooltip-position': 'right' },
  });
  setIcon(el, icon);
  el.addEventListener('click', (evt) => callback(evt));
  return el;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `workspace.leftRibbon`. Plugins lesen die Knöpfe, um sie zu
 * ordnen oder zu verstecken (Commander). Reihenfolge und Sichtbarkeit richten sie am DOM aus;
 * gespeichert wird davon in Mycel noch nichts.
 */
export class WorkspaceRibbon {
  readonly #host: RibbonHost | null;
  readonly #added = new Map<string, { buttonEl: HTMLElement; registration: Disposable }>();

  /** Die ganze Leiste; Plugins blenden sie aus oder lesen ihre Größe (Auto Hide). */
  readonly containerEl: HTMLElement;

  /** Ohne `host` nimmt die Leiste keine Knöpfe auf, so die leere rechte. */
  constructor(
    readonly ribbonItemsEl: HTMLElement,
    host: RibbonHost | null = null,
  ) {
    this.#host = host;
    this.containerEl = ribbonItemsEl.closest<HTMLElement>('.side-dock-ribbon') ?? ribbonItemsEl;
  }

  /** Die Knöpfe in Anzeigereihenfolge; bei jedem Zugriff neu aus dem DOM. */
  get items(): RibbonItem[] {
    return [...this.ribbonItemsEl.children].map((child) => {
      const buttonEl = child as HTMLElement;
      const title = buttonEl.getAttribute('aria-label') ?? '';
      const added = [...this.#added].find(([, item]) => item.buttonEl === buttonEl);
      return { id: added?.[0] ?? title, title, hidden: Boolean(buttonEl.hidden), buttonEl };
    });
  }

  /**
   * Hängt einen Knopf an, wie `Plugin.addRibbonIcon`, aber unter eigener ID und ohne Aufräumen beim
   * Entladen (Commander, Notebook Navigator, Terminal).
   */
  addRibbonItemButton(
    id: string,
    icon: string,
    title: string,
    callback: (evt: MouseEvent) => unknown,
  ): HTMLElement {
    this.#remove(id);
    const buttonEl = createRibbonButton(this.ribbonItemsEl.ownerDocument, icon, title, callback);
    if (this.#host) {
      this.#added.set(id, { buttonEl, registration: this.#host.addRibbonItem(buttonEl) });
    }
    return buttonEl;
  }

  /** Nimmt einen Knopf wieder heraus; Plugins nennen ihn bei der ID oder beim Titel. */
  removeRibbonAction(idOrTitle: string): void {
    const byTitle = [...this.#added].find(
      ([, { buttonEl }]) => buttonEl.getAttribute('aria-label') === idOrTitle,
    );
    this.#remove(this.#added.has(idOrTitle) ? idOrTitle : (byTitle?.[0] ?? ''));
  }

  show(): void {
    this.containerEl.style.removeProperty('display');
  }

  hide(): void {
    this.containerEl.style.display = 'none';
  }

  #remove(id: string): void {
    this.#added.get(id)?.registration.dispose();
    this.#added.delete(id);
  }

  /** Meldet Änderungen an Reihenfolge oder Sichtbarkeit; Plugins hängen sich hier ein. */
  onChange(_save?: boolean): void {}
}
