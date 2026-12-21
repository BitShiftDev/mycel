import { Menu as MenuView, type MenuItemOptions } from '@mycel/api-v2';
import { currentWorkbench } from '../api/app-context';
import { Component } from '../api/component';

/** Position für `Menu.showAtPosition`, wie `MenuPositionDef` in `obsidian.d.ts`. */
export interface MenuPositionDef {
  x: number;
  y: number;
  width?: number;
  overlap?: boolean;
  left?: boolean;
}

/**
 * Ein Eintrag in einem {@link Menu}. Plugins bekommen ihn in `addItem` und setzen ihn über die
 * Methoden; gezeichnet wird erst beim Anzeigen.
 */
export class MenuItem {
  /** @internal */ title: string | DocumentFragment = '';
  /** @internal */ icon: string | null = null;
  /** @internal */ checked: boolean | null = null;
  /** @internal */ disabled = false;
  /** @internal */ warning = false;
  /** @internal */ isLabel = false;
  /** @internal */ section = '';
  /** @internal */ callback: ((evt: MouseEvent | KeyboardEvent) => unknown) | null = null;
  /**
   * Untermenü aus {@link setSubmenu} (inoffiziell). Copilot ruft `setSubmenu()` und liest danach
   * dieses Feld.
   */
  submenu: Menu | null = null;

  setTitle(title: string | DocumentFragment): this {
    this.title = title;
    return this;
  }

  setIcon(icon: string | null): this {
    this.icon = icon;
    return this;
  }

  setChecked(checked: boolean | null): this {
    this.checked = checked;
    return this;
  }

  setDisabled(disabled: boolean): this {
    this.disabled = disabled;
    return this;
  }

  setWarning(isWarning: boolean): this {
    this.warning = isWarning;
    return this;
  }

  setIsLabel(isLabel: boolean): this {
    this.isLabel = isLabel;
    return this;
  }

  onClick(callback: (evt: MouseEvent | KeyboardEvent) => unknown): this {
    this.callback = callback;
    return this;
  }

  setSection(section: string): this {
    this.section = section;
    return this;
  }

  /**
   * Macht den Eintrag zum Untermenü und gibt es zurück (inoffiziell, nicht in `obsidian.d.ts`;
   * 18 der Korpus-Plugins nutzen es, Bauplan 6.2, Stufe 3). Ein zweiter Aufruf liefert dasselbe
   * Menü. Ohne die Methode warf der Aufbau des ganzen Kontextmenüs, und es ging nicht auf.
   */
  setSubmenu(): Menu {
    this.submenu ??= new Menu();
    return this.submenu;
  }
}

/** Trennlinie zwischen Einträgen; Plugins bekommen sie nur als Typ zu sehen. */
export class MenuSeparator {}

type Entry = MenuItem | MenuSeparator;

/** Menü und Rückrufe je Instanz; außerhalb, damit Unterklassen von Plugins nichts überdecken. */
const menuState = new WeakMap<
  Menu,
  {
    entries: Entry[];
    view: MenuView | null;
    hideCallbacks: (() => unknown)[];
    dom: HTMLElement | null;
  }
>();

function stateOf(menu: Menu) {
  let state = menuState.get(menu);
  if (!state) {
    state = { entries: [], view: null, hideCallbacks: [], dom: null };
    menuState.set(menu, state);
  }
  return state;
}

/**
 * Ordnet Einträge nach `setSection`: Abschnitte in der Reihenfolge ihres ersten Eintrags, dazwischen
 * Trennlinien. Ohne Abschnitte bleiben Reihenfolge und eigene Trennlinien, wie das Plugin sie
 * angelegt hat.
 */
function arrange(entries: readonly Entry[]): Entry[] {
  const items = entries.filter((entry): entry is MenuItem => entry instanceof MenuItem);
  if (!items.some((item) => item.section !== '')) return [...entries];
  const sections = new Map<string, MenuItem[]>();
  for (const item of items) {
    const list = sections.get(item.section) ?? [];
    list.push(item);
    sections.set(item.section, list);
  }
  return [...sections.values()].flatMap((list, index) =>
    index === 0 ? list : [new MenuSeparator(), ...list],
  );
}

/**
 * Kontextmenü für Plugins (Bauplan 6.2, Stufe 1). Gezeichnet wird mit dem Menü aus API v2, also
 * als reines DOM mit `.menu` und `.menu-item` (Bauplan 4.1). Wie in `obsidian.d.ts` ist das Menü
 * eine {@link Component}: Es wird beim Anzeigen geladen und beim Schließen entladen, Kinder eines
 * Plugins räumen sich so mit auf.
 */
export class Menu extends Component {
  /**
   * Das Element des Menüs (inoffiziell), schon bevor es aufgeht: Note Toolbar setzt daran Klassen
   * und Attribute für sein Untermenü. Es bleibt über Öffnen und Schließen dasselbe.
   */
  get dom(): HTMLElement {
    const state = stateOf(this);
    if (!state.dom) {
      state.dom = currentWorkbench().document.createElement('div');
      state.dom.className = 'menu';
    }
    return state.dom;
  }

  /** Die Einträge in der Reihenfolge des Anlegens (inoffiziell); Trennlinien fehlen darin. */
  get items(): MenuItem[] {
    return stateOf(this).entries.filter((entry): entry is MenuItem => entry instanceof MenuItem);
  }

  /** Öffnet ein Menü an der Stelle des Ereignisses, sobald der aktuelle Ablauf Einträge ergänzt hat. */
  static forEvent(evt: PointerEvent | MouseEvent): Menu {
    const menu = new Menu();
    queueMicrotask(() => {
      if (!stateOf(menu).view) menu.showAtMouseEvent(evt);
    });
    return menu;
  }

  setNoIcon(): this {
    return this;
  }

  /** Native Menüs des Systems nutzt Mycel nicht; das DOM-Menü passt zu Themes. */
  setUseNativeMenu(_useNativeMenu: boolean): this {
    return this;
  }

  addItem(cb: (item: MenuItem) => unknown): this {
    const item = new MenuItem();
    cb(item);
    stateOf(this).entries.push(item);
    return this;
  }

  addSeparator(): this {
    stateOf(this).entries.push(new MenuSeparator());
    return this;
  }

  setParentElement(_el: HTMLElement): this {
    return this;
  }

  showAtMouseEvent(evt: MouseEvent): this {
    const target = evt.target;
    const doc = target instanceof Node ? (target.ownerDocument ?? undefined) : undefined;
    evt.preventDefault();
    return this.showAtPosition({ x: evt.clientX, y: evt.clientY }, doc);
  }

  showAtPosition(position: MenuPositionDef, doc?: Document): this {
    stateOf(this).view?.hide();
    const workbench = currentWorkbench();
    viewFor(this).showAtPosition(position, doc ?? workbench.document);
    return this;
  }

  onHistoryBack(): void {
    this.hide();
  }

  hide(): this {
    stateOf(this).view?.hide();
    return this;
  }

  close(): void {
    this.hide();
  }

  onHide(callback: () => unknown): void {
    stateOf(this).hideCallbacks.push(callback);
  }
}

/**
 * Hängt die Einträge eines Plugin-Menüs an ein Menü der App, etwa für Ereignisse wie
 * `property-menu`.
 */
export function appendMenuEntries(menu: Menu, target: MenuView): void {
  for (const entry of arrange(stateOf(menu).entries)) {
    if (entry instanceof MenuItem) target.addItem(toOptions(entry));
    else target.addSeparator();
  }
}

/**
 * Baut das Menü der App zu einem Plugin-Menü, im Element `menu.dom`. Solange es offen ist, ist das
 * Plugin-Menü geladen; beim Schließen entlädt es sich und ruft die Rückrufe aus `onHide`.
 * Untermenüs bekommen so je Öffnen ein eigenes, mit demselben Lebenszyklus.
 */
function viewFor(menu: Menu): MenuView {
  const state = stateOf(menu);
  const view = new MenuView(currentWorkbench().icons).useElement(menu.dom);
  appendMenuEntries(menu, view);
  view.onShow(() => {
    state.view = view;
    menu.load();
  });
  view.onHide(() => {
    if (state.view !== view) return;
    state.view = null;
    menu.unload();
    for (const callback of state.hideCallbacks) {
      try {
        callback();
      } catch (error) {
        console.error('Fehler in Menu.onHide():', error);
      }
    }
  });
  return view;
}

function toOptions(item: MenuItem): MenuItemOptions {
  return {
    title: item.title,
    ...(item.icon ? { icon: item.icon } : {}),
    ...(item.checked === null ? {} : { checked: item.checked }),
    ...(item.submenu ? { submenu: viewFor(item.submenu) } : {}),
    disabled: item.disabled,
    warning: item.warning,
    label: item.isLabel,
    onClick: (event) => item.callback?.(event),
  };
}
