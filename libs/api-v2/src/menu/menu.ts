import { deviceKind } from '@mycel/core';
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
  /**
   * Untermenü: Der Eintrag öffnet es beim Überfahren, per Klick, Eingabe oder Pfeil nach rechts,
   * statt `onClick` aufzurufen.
   */
  readonly submenu?: Menu;
  onClick(event: MouseEvent | KeyboardEvent): unknown;
}

type Entry = MenuItemOptions | 'separator';

/** Abstand zum Fensterrand, den das Menü mindestens hält. */
const EDGE_GAP = 4;

/**
 * So lange wartet ein Untermenü, bevor es beim Überfahren auf- oder zugeht. Wer schräg vom Eintrag
 * ins offene Untermenü zieht, streift Nachbarn; ohne die Pause klappte es dabei zu.
 */
const SUBMENU_DELAY_MS = 150;

/**
 * Ein Kontextmenü als reines DOM mit der Struktur, die Themes kennen: `.menu` mit
 * `.menu-item`, `.menu-item-icon`, `.menu-item-title` und `.menu-separator` (Bauplan 4.1:
 * `Menu` bleibt Vanilla-DOM; Bauplan 6.3).
 *
 * Das Menü öffnet in dem Dokument, in dem es gebraucht wird, auch in einem Popout-Fenster. Es
 * schließt nach einer Auswahl, mit Escape, bei einem Klick daneben, wenn das Fenster den Fokus
 * verliert und wenn sich seine Größe ändert. Bedienbar mit Pfeiltasten, Pos1/Ende und Eingabe.
 *
 * Untermenüs sind eigene `Menu`s, die neben ihrem Eintrag aufgehen (`.menu-item.has-submenu`,
 * Pfeil `.menu-item-icon.mod-submenu`). Eine Auswahl darin schließt die ganze Kette, Escape und
 * Pfeil nach links nur das Untermenü.
 */
export class Menu {
  private readonly entries: Entry[] = [];
  private dom: HTMLElement | null = null;
  private element: HTMLElement | null = null;
  private cleanup: (() => void)[] = [];
  private readonly hideListeners: (() => void)[] = [];
  private readonly showListeners: (() => void)[] = [];
  /** Das Menü, aus dessen Eintrag dieses als Untermenü aufging. */
  private parent: Menu | null = null;
  private openChild: { menu: Menu; itemEl: HTMLElement } | null = null;
  private hoverTimer: { view: Window; id: number } | null = null;

  constructor(private readonly icons?: IconRegistry) {}

  /**
   * Zeichnet in dieses Element statt in ein neues. Plugins setzen an `menu.dom` Klassen und
   * Attribute, bevor das Menü aufgeht; die bleiben, nur die Einträge werden neu geschrieben.
   */
  useElement(element: HTMLElement): this {
    this.element = element;
    return this;
  }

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

  /** Wird bei jedem Öffnen aufgerufen, bevor das Menü den Fokus nimmt. */
  onShow(listener: () => void): this {
    this.showListeners.push(listener);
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

    const menuEl = this.render(document);
    const { innerWidth, innerHeight } = view;
    const { width, height } = menuEl.getBoundingClientRect();
    const left = Math.max(EDGE_GAP, Math.min(position.x, innerWidth - width - EDGE_GAP));
    const wanted = position.above ? position.y - height : position.y;
    const top = Math.max(EDGE_GAP, Math.min(wanted, innerHeight - height - EDGE_GAP));
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;

    const onPointerDown = (event: PointerEvent) => {
      if (!this.chainContains(event.target as Node)) this.hide();
    };
    const onBlur = () => this.hide();
    // Die Lage steht in festen Pixeln. Nach Vollbild, Maximieren oder Zoom stünde das Menü
    // sonst mitten im Fenster statt an seinem Knopf; wie ein natives Menü schließt es deshalb.
    // Auf dem Handy liegt es am unteren Rand, und die Höhe ändert sich mit der Tastatur, die
    // zuklappt, sobald das Menü den Fokus nimmt.
    const isMobile = deviceKind() !== 'desktop';
    const onResize = () => {
      if (!isMobile || view.innerWidth !== innerWidth) this.hide();
    };
    view.addEventListener('resize', onResize);
    // Erst nach dem auslösenden Ereignis lauschen, sonst schließt dessen Rest das Menü sofort.
    const timer = view.setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown, true);
      view.addEventListener('blur', onBlur);
    });
    this.cleanup = [
      () => view.clearTimeout(timer),
      () => document.removeEventListener('pointerdown', onPointerDown, true),
      () => view.removeEventListener('blur', onBlur),
      () => view.removeEventListener('resize', onResize),
    ];

    for (const listener of this.showListeners) listener();
    (this.items()[0] ?? menuEl).focus();
  }

  /** Baut das Element samt Einträgen und hängt es an den `body` des Dokuments. */
  private render(document: Document): HTMLElement {
    const menuEl = this.element ?? document.createElement('div');
    menuEl.classList.add('menu');
    menuEl.classList.toggle('mod-submenu', this.parent !== null);
    menuEl.setAttribute('role', 'menu');
    menuEl.tabIndex = -1;
    const entries = this.entries.at(-1) === 'separator' ? this.entries.slice(0, -1) : this.entries;
    menuEl.replaceChildren(...entries.map((entry) => this.renderEntry(document, entry)));
    document.body.append(menuEl);
    this.dom = menuEl;
    menuEl.addEventListener('keydown', this.onKeyDown);
    menuEl.addEventListener('mousedown', this.onMouseDown);
    return menuEl;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => this.handleKey(event);

  /**
   * Der Klick nähme dem Text darunter sonst die Auswahl, und der Cursor stünde nach dem Menü am Anfang
   * der Notiz. Felder, die ein Plugin in einen Eintrag setzt, brauchen ihn aber für den Fokus.
   */
  private readonly onMouseDown = (event: MouseEvent): void => {
    if (!(event.target as Element).closest('input, textarea, select')) event.preventDefault();
  };

  /** Öffnet ein Untermenü neben seinem Eintrag, rechts davon oder, wenn dort kein Platz ist, links. */
  private openSubmenu(child: Menu, itemEl: HTMLElement, focus: boolean): void {
    this.cancelHover();
    if (this.openChild?.menu === child) {
      if (focus) child.focusFirst();
      return;
    }
    this.openChild?.menu.hide();
    const document = itemEl.ownerDocument;
    const view = document.defaultView;
    if (!view || !this.dom) return;
    child.hide();
    child.parent = this;
    const menuEl = child.render(document);
    // Wer ins Untermenü zieht, will es behalten: ein angesetztes Schließen fällt weg.
    const onEnter = () => this.cancelHover();
    menuEl.addEventListener('pointerenter', onEnter);
    child.cleanup = [() => menuEl.removeEventListener('pointerenter', onEnter)];

    const item = itemEl.getBoundingClientRect();
    const { width, height } = menuEl.getBoundingClientRect();
    const right = item.right + EDGE_GAP;
    const left =
      right + width <= view.innerWidth - EDGE_GAP
        ? right
        : Math.max(EDGE_GAP, item.left - width - EDGE_GAP);
    const top = Math.max(EDGE_GAP, Math.min(item.top - 4, view.innerHeight - height - EDGE_GAP));
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;

    this.openChild = { menu: child, itemEl };
    itemEl.classList.add('is-active');
    itemEl.setAttribute('aria-expanded', 'true');
    for (const listener of child.showListeners) listener();
    if (focus) child.focusFirst();
  }

  private closeSubmenu(): void {
    this.cancelHover();
    this.openChild?.menu.hide();
  }

  /** Setzt das Öffnen oder Schließen eines Untermenüs beim Überfahren nach kurzer Pause an. */
  private scheduleHover(view: Window, run: () => void): void {
    this.cancelHover();
    this.hoverTimer = {
      view,
      id: view.setTimeout(() => {
        this.hoverTimer = null;
        run();
      }, SUBMENU_DELAY_MS),
    };
  }

  private cancelHover(): void {
    if (!this.hoverTimer) return;
    this.hoverTimer.view.clearTimeout(this.hoverTimer.id);
    this.hoverTimer = null;
  }

  private focusFirst(): void {
    (this.items()[0] ?? this.dom)?.focus();
  }

  /** Liegt das Ziel in diesem Menü oder einem seiner offenen Untermenüs? */
  private chainContains(target: Node): boolean {
    return (
      (this.dom?.contains(target) ?? false) || (this.openChild?.menu.chainContains(target) ?? false)
    );
  }

  private root(): Menu {
    return this.parent ? this.parent.root() : this;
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
    this.closeSubmenu();
    this.dom = null;
    for (const run of this.cleanup) run();
    this.cleanup = [];
    dom.removeEventListener('keydown', this.onKeyDown);
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.remove();
    const parent = this.parent;
    if (parent?.openChild?.menu === this) {
      parent.openChild.itemEl.classList.remove('is-active');
      parent.openChild.itemEl.setAttribute('aria-expanded', 'false');
      parent.openChild = null;
    }
    this.parent = null;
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
    if (entry.checked) itemEl.append(this.trailingIcon(document, 'mod-checked', 'check'));
    const submenu = entry.submenu;
    if (submenu) {
      itemEl.classList.add('has-submenu');
      itemEl.setAttribute('aria-haspopup', 'menu');
      itemEl.setAttribute('aria-expanded', 'false');
      itemEl.append(this.trailingIcon(document, 'mod-submenu', 'chevron-right'));
    }
    if (entry.label) return itemEl;

    itemEl.addEventListener('click', (event) => this.select(entry, event, itemEl));
    itemEl.addEventListener('pointermove', () => {
      if (entry.disabled) return;
      if (itemEl.ownerDocument.activeElement !== itemEl) itemEl.focus();
      const view = itemEl.ownerDocument.defaultView;
      const open = this.openChild;
      if (!view || this.hoverTimer || (open && open.itemEl === itemEl)) return;
      if (submenu) this.scheduleHover(view, () => this.openSubmenu(submenu, itemEl, false));
      else if (open) this.scheduleHover(view, () => this.closeSubmenu());
    });
    itemEl.addEventListener('pointerleave', () => {
      if (this.openChild?.itemEl !== itemEl) this.cancelHover();
    });
    itemEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ' || (submenu && event.key === 'ArrowRight')) {
        event.preventDefault();
        event.stopPropagation();
        this.select(entry, event, itemEl);
      }
    });
    return itemEl;
  }

  private trailingIcon(document: Document, modifier: string, icon: string): HTMLElement {
    const iconEl = document.createElement('div');
    iconEl.className = `menu-item-icon ${modifier}`;
    const svg = this.icons?.createElement(document, icon);
    if (svg) iconEl.append(svg);
    return iconEl;
  }

  private select(
    entry: MenuItemOptions,
    event: MouseEvent | KeyboardEvent,
    itemEl: HTMLElement,
  ): void {
    if (entry.disabled || entry.label) return;
    if (entry.submenu) {
      this.openSubmenu(entry.submenu, itemEl, event instanceof KeyboardEvent);
      return;
    }
    this.root().hide();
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
      case 'ArrowLeft': {
        const parent = this.parent;
        if (!parent && event.key === 'ArrowLeft') return;
        event.preventDefault();
        const itemEl = parent?.openChild?.itemEl;
        this.hide();
        itemEl?.focus();
        return;
      }
      case 'Tab':
        event.preventDefault();
        this.root().hide();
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
