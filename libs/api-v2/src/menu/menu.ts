import type { IconRegistry } from '../icons/icon-registry';

/** Ein Eintrag im Menü. */
export interface MenuItemOptions {
  /** Text oder fertiges DOM (`DocumentFragment` von Plugins), das kopiert wird. */
  readonly title: string | DocumentFragment;
  readonly icon?: string;
  readonly disabled?: boolean;
  /** Ein Eintrag mit Warncharakter, etwa „Schließen“ oder „Löschen“. */
  readonly warning?: boolean;
  /** Zeigt ein Häkchen; `undefined` heißt: kein Schalter. */
  readonly checked?: boolean;
  /** Reine Beschriftung, nicht auswählbar. */
  readonly label?: boolean;
  onClick(event: MouseEvent | KeyboardEvent): unknown;
}

type Entry = MenuItemOptions | 'separator';

/** Abstand zum Fensterrand, den das Menü mindestens hält. */
const EDGE_GAP = 4;

/**
 * Ein Kontextmenü als reines DOM mit der Struktur, die Themes kennen: `.menu` mit
 * `.menu-item`, `.menu-item-icon`, `.menu-item-title` und `.menu-separator` (Bauplan 4.1:
 * `Menu` bleibt Vanilla-DOM; Bauplan 6.3).
 *
 * Das Menü öffnet in dem Dokument, in dem es gebraucht wird, auch in einem Popout-Fenster. Es
 * schließt nach einer Auswahl, mit Escape, bei einem Klick daneben, wenn das Fenster den Fokus
 * verliert und wenn sich seine Größe ändert. Bedienbar mit Pfeiltasten, Pos1/Ende und Eingabe.
 */
export class Menu {
  private readonly entries: Entry[] = [];
  private dom: HTMLElement | null = null;
  private cleanup: (() => void)[] = [];
  private readonly hideListeners: (() => void)[] = [];

  constructor(private readonly icons?: IconRegistry) {}

  addItem(item: MenuItemOptions): this {
    this.entries.push(item);
    return this;
  }

  addSeparator(): this {
    if (this.entries.length > 0 && this.entries.at(-1) !== 'separator') {
      this.entries.push('separator');
    }
    return this;
  }

  /** Wird einmal aufgerufen, wenn das Menü schließt. */
  onHide(listener: () => void): this {
    this.hideListeners.push(listener);
    return this;
  }

  get isOpen(): boolean {
    return this.dom !== null;
  }

  /**
   * Zeigt das Menü an einer Stelle des Dokuments; es bleibt ganz im sichtbaren Bereich. Mit
   * `above` liegt seine Unterkante an der Stelle, etwa über einem Knopf am Fensterrand.
   */
  showAtPosition(
    position: { readonly x: number; readonly y: number; readonly above?: boolean },
    document: Document,
  ): void {
    this.hide();
    const view = document.defaultView;
    if (!view) return;

    const menuEl = document.createElement('div');
    menuEl.className = 'menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.tabIndex = -1;
    const entries = this.entries.at(-1) === 'separator' ? this.entries.slice(0, -1) : this.entries;
    for (const entry of entries) menuEl.append(this.renderEntry(document, entry));
    document.body.append(menuEl);
    this.dom = menuEl;

    const { innerWidth, innerHeight } = view;
    const { width, height } = menuEl.getBoundingClientRect();
    const left = Math.max(EDGE_GAP, Math.min(position.x, innerWidth - width - EDGE_GAP));
    const wanted = position.above ? position.y - height : position.y;
    const top = Math.max(EDGE_GAP, Math.min(wanted, innerHeight - height - EDGE_GAP));
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;

    const onPointerDown = (event: PointerEvent) => {
      if (!menuEl.contains(event.target as Node)) this.hide();
    };
    const onBlur = () => this.hide();
    // Die Lage steht in festen Pixeln. Nach Vollbild, Maximieren oder Zoom stünde das Menü
    // sonst mitten im Fenster statt an seinem Knopf; wie ein natives Menü schließt es deshalb.
    const onResize = () => this.hide();
    view.addEventListener('resize', onResize);
    // Erst nach dem auslösenden Ereignis lauschen, sonst schließt dessen Rest das Menü sofort.
    const timer = view.setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown, true);
      view.addEventListener('blur', onBlur);
    });
    menuEl.addEventListener('keydown', (event) => this.handleKey(event));
    this.cleanup = [
      () => view.clearTimeout(timer),
      () => document.removeEventListener('pointerdown', onPointerDown, true),
      () => view.removeEventListener('blur', onBlur),
      () => view.removeEventListener('resize', onResize),
    ];

    (this.items()[0] ?? menuEl).focus();
  }

  /** Zeigt das Menü an der Stelle eines Mausereignisses, etwa bei `contextmenu`. */
  showAtMouseEvent(event: MouseEvent): void {
    const target = event.target;
    const document = target instanceof Node ? (target.ownerDocument ?? null) : null;
    if (!document) return;
    event.preventDefault();
    this.showAtPosition({ x: event.clientX, y: event.clientY }, document);
  }

  hide(): void {
    const dom = this.dom;
    if (!dom) return;
    this.dom = null;
    for (const run of this.cleanup) run();
    this.cleanup = [];
    dom.remove();
    for (const listener of this.hideListeners) listener();
  }

  private renderEntry(document: Document, entry: Entry): HTMLElement {
    if (entry === 'separator') {
      const separatorEl = document.createElement('div');
      separatorEl.className = 'menu-separator';
      separatorEl.setAttribute('role', 'separator');
      return separatorEl;
    }
    const itemEl = document.createElement('div');
    itemEl.className = 'menu-item';
    const checkable = entry.checked !== undefined;
    itemEl.setAttribute('role', checkable ? 'menuitemcheckbox' : 'menuitem');
    itemEl.tabIndex = -1;
    itemEl.classList.toggle('is-disabled', entry.disabled === true || entry.label === true);
    itemEl.classList.toggle('is-label', entry.label === true);
    itemEl.classList.toggle('is-warning', entry.warning === true);
    if (entry.disabled) itemEl.setAttribute('aria-disabled', 'true');
    if (checkable) itemEl.setAttribute('aria-checked', String(entry.checked));

    const iconEl = document.createElement('div');
    iconEl.className = 'menu-item-icon';
    const svg = entry.icon ? this.icons?.createElement(document, entry.icon) : null;
    if (svg) iconEl.append(svg);
    const titleEl = document.createElement('div');
    titleEl.className = 'menu-item-title';
    if (typeof entry.title === 'string') titleEl.textContent = entry.title;
    else titleEl.append(document.importNode(entry.title, true));
    itemEl.append(iconEl, titleEl);
    if (entry.checked) {
      const checkEl = document.createElement('div');
      checkEl.className = 'menu-item-icon mod-checked';
      const check = this.icons?.createElement(document, 'check');
      if (check) checkEl.append(check);
      itemEl.append(checkEl);
    }
    if (entry.label) return itemEl;

    itemEl.addEventListener('click', (event) => this.select(entry, event));
    itemEl.addEventListener('pointermove', () => {
      if (!entry.disabled && itemEl.ownerDocument.activeElement !== itemEl) itemEl.focus();
    });
    itemEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.select(entry, event);
      }
    });
    return itemEl;
  }

  private select(entry: MenuItemOptions, event: MouseEvent | KeyboardEvent): void {
    if (entry.disabled || entry.label) return;
    this.hide();
    entry.onClick(event);
  }

  private items(): HTMLElement[] {
    return [...(this.dom?.querySelectorAll<HTMLElement>('.menu-item:not(.is-disabled)') ?? [])];
  }

  private handleKey(event: KeyboardEvent): void {
    const items = this.items();
    const current = items.indexOf(event.target as HTMLElement);
    let next: number | null = null;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.hide();
        return;
      case 'Tab':
        event.preventDefault();
        this.hide();
        return;
      case 'ArrowDown':
        next = (current + 1) % items.length;
        break;
      case 'ArrowUp':
        next = (current - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
    }
    if (next === null || items.length === 0) return;
    event.preventDefault();
    items[next]?.focus();
  }
}
