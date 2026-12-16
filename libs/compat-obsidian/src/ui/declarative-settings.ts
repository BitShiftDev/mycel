/**
 * Zeichnet die deklarativen Einstellungen eines Tabs (seit API 1.13): Gruppen, Listen,
 * Unterseiten und Zeilen als reines DOM mit den Klassen der `Setting`-Zeilen (Bauplan 6.3).
 *
 * Abweichungen vom Vorbild mit Absicht: Der Hinzufügen-Knopf einer Liste trägt seinen Namen
 * sichtbar statt nur im Tooltip, die Unterseite hat einen beschrifteten Zurück-Knopf, und
 * Umsortieren geht auch mit den Pfeiltasten.
 */
import { setIcon } from '../api/icons';
import { createChild, createElement, documentOf, splitClasses } from '../dom/create-element';
import { ButtonComponent, DisplayValueComponent } from './components';
import { bindControl, type ControlHost } from './setting-controls';
import type {
  Dynamic,
  SettingDefinition,
  SettingDefinitionGroup,
  SettingDefinitionItem,
  SettingDefinitionList,
  SettingDefinitionPage,
  SettingGroupItem,
} from './setting-definitions';
import { SettingGroup, type SettingPage } from './setting-group';
import { Setting } from './setting';

export interface DeclarativeTab extends ControlHost {
  readonly containerEl: HTMLElement;
  settingItems: SettingDefinitionItem[];
  update(): void;
}

const KEY_ATTRIBUTE = 'data-mycel-setting';
const FOCUSABLE = 'input, select, textarea, button, [tabindex]';
const INTERACTIVE = 'a, button, input, select, textarea, .clickable-icon, .checkbox-container';

const renderers = new WeakMap<DeclarativeTab, DeclarativeSettings>();

/** Zeichnet `tab.settingItems` neu; die offene Unterseite und der Fokus bleiben erhalten. */
export function renderDefinitions(tab: DeclarativeTab): void {
  let renderer = renderers.get(tab);
  if (!renderer) renderers.set(tab, (renderer = new DeclarativeSettings(tab)));
  renderer.render();
}

/** Wertet `visible` und `disabled` der gezeichneten Zeilen neu aus. */
export function refreshDefinitions(tab: DeclarativeTab): void {
  renderers.get(tab)?.refresh();
}

/** Baut alles ab, beim Verlassen des Tabs; das nächste Zeichnen beginnt auf der ersten Seite. */
export function closeDefinitions(tab: DeclarativeTab): void {
  renderers.get(tab)?.close();
  renderers.delete(tab);
}

/** Merkt, wo der Fokus stand, um ihn nach dem Neuzeichnen wiederzufinden. */
interface FocusMemory {
  key: string;
  position: number;
  group: string;
  row: number;
  value: string | null;
  selection: readonly [number, number] | null;
}

class DeclarativeSettings {
  /** Offene Unterseiten, von außen nach innen. */
  private path: string[] = [];
  private cleanups: (() => void)[] = [];
  private refreshers: (() => void)[] = [];
  private custom: { key: string; page: SettingPage } | null = null;
  /** Suchbegriffe je Gruppe; sie überleben das Neuzeichnen. */
  private readonly queries = new Map<string, string>();
  private readonly scroll: number[] = [];
  private dragged: { group: string; index: number } | null = null;

  constructor(private readonly tab: DeclarativeTab) {}

  render(): void {
    const chain = this.resolvePath();
    const open = chain.at(-1);
    const key = this.path.join('\u0000');
    // Eine selbst gezeichnete Unterseite behält ihren Zustand; `update()` baut sie nicht neu.
    if (open?.page && this.custom?.key === key && this.custom.page.rootEl.isConnected) return;

    const focus = this.rememberFocus();
    this.teardown();
    const { containerEl } = this.tab;
    containerEl.replaceChildren();
    if (!open) {
      this.renderItems(containerEl, this.tab.settingItems);
    } else if (open.page) {
      this.openCustomPage(containerEl, open, key);
    } else {
      const pageEl = createChild(containerEl, 'div', 'setting-page');
      this.renderTitlebar(createChild(pageEl, 'div', 'setting-page-titlebar'), open.name);
      this.renderItems(createChild(pageEl, 'div', 'setting-page-content'), open.items ?? []);
    }
    this.refresh();
    this.restoreFocus(focus);
  }

  refresh(): void {
    for (const refresh of this.refreshers) refresh();
  }

  close(): void {
    this.teardown();
    this.path = [];
    this.scroll.length = 0;
    this.queries.clear();
    this.tab.containerEl.replaceChildren();
  }

  private teardown(): void {
    for (const cleanup of this.cleanups.splice(0)) safely(cleanup);
    this.refreshers = [];
    const page = this.custom?.page;
    this.custom = null;
    if (page) safely(() => page.hide());
  }

  /** Die Definitionen der offenen Seiten; verschwundene oder verborgene Seiten fallen weg. */
  private resolvePath(): SettingDefinitionPage[] {
    let items = this.tab.settingItems;
    const chain: SettingDefinitionPage[] = [];
    for (const segment of this.path) {
      const page = pagesOf(items).find((candidate) => pageKey(candidate) === segment);
      if (!page || !evaluate(page.visible, true)) break;
      chain.push(page);
      items = page.items ?? [];
    }
    this.path.length = chain.length;
    return chain;
  }

  private navigate(segment: string): void {
    this.scroll.push(this.tab.containerEl.parentElement?.scrollTop ?? 0);
    this.path.push(segment);
    this.render();
    this.setScroll(0);
    this.tab.containerEl
      .querySelector<HTMLElement>('.mycel-setting-back')
      ?.focus({ preventScroll: true });
  }

  private back(): void {
    const segment = this.path.pop();
    this.render();
    this.setScroll(this.scroll.pop() ?? 0);
    const entry = [...this.tab.containerEl.querySelectorAll<HTMLElement>('[data-mycel-page]')];
    entry
      .find((el) => el.dataset['mycelPage'] === segment)
      ?.querySelector<HTMLElement>('.setting-item-info')
      ?.focus({ preventScroll: true });
  }

  private setScroll(top: number): void {
    const scroller = this.tab.containerEl.parentElement;
    if (scroller) scroller.scrollTop = top;
  }

  private renderTitlebar(titlebarEl: HTMLElement, title: string): void {
    titlebarEl.classList.add('mycel-setting-titlebar');
    const backEl = createElement(documentOf(titlebarEl), 'button', {
      cls: 'mycel-setting-back',
      attr: { type: 'button' },
    });
    setIcon(createChild(backEl, 'span'), 'chevron-left');
    createChild(backEl, 'span', { text: 'Zurück' });
    backEl.addEventListener('click', () => this.back());
    titlebarEl.prepend(backEl);
    createChild(titlebarEl, 'div', { cls: 'setting-page-title', text: title });
  }

  private openCustomPage(
    containerEl: HTMLElement,
    definition: SettingDefinitionPage,
    key: string,
  ): void {
    try {
      const page = definition.page?.();
      if (!page) return;
      this.custom = { key, page };
      page.title ||= definition.name;
      page.titlebarEl.replaceChildren();
      this.renderTitlebar(page.titlebarEl, page.title);
      containerEl.append(page.rootEl);
      page.display();
    } catch (error) {
      console.error(`Unterseite "${definition.name}" konnte nicht angezeigt werden:`, error);
      createChild(containerEl, 'div', {
        cls: 'setting-item-error',
        text: `Diese Seite konnte nicht angezeigt werden: ${String(error)}`,
      });
      // Ohne Titelleiste gäbe es keinen Weg zurück.
      if (!this.custom) this.renderTitlebar(createChild(containerEl, 'div'), definition.name);
    }
  }

  /** Lose Zeilen und Unterseiten sammeln sich in Gruppen ohne Überschrift. */
  private renderItems(containerEl: HTMLElement, items: readonly SettingDefinitionItem[]): void {
    const keys = uniqueKeys();
    let loose: SettingGroupItem[] = [];
    const flush = () => {
      if (loose.length === 0) return;
      this.renderGroup(containerEl, { type: 'group', items: loose }, keys(''));
      loose = [];
    };
    for (const item of items) {
      if (isGroup(item)) {
        flush();
        this.renderGroup(containerEl, item, keys(item.id ?? item.heading ?? ''));
      } else {
        loose.push(item);
      }
    }
    flush();
  }

  private renderGroup(
    containerEl: HTMLElement,
    definition: SettingDefinitionGroup,
    groupKey: string,
  ): void {
    const group = new SettingGroup(containerEl);
    const groupEl = group.listEl.parentElement!;
    if (definition.heading) group.setHeading(definition.heading);
    const classes = splitClasses(definition.cls);
    if (classes.length > 0) group.addClass(...classes);
    this.refreshers.push(() => {
      groupEl.hidden = !evaluate(definition.visible, true);
    });

    const { search } = definition;
    if (search) {
      group.addSearch((component) => {
        component.inputEl.setAttribute(KEY_ATTRIBUTE, `${groupKey}/?search`);
        if (search.placeholder) component.setPlaceholder(search.placeholder);
        component.setValue(this.queries.get(groupKey) ?? '').onChange((query) => {
          this.queries.set(groupKey, query);
          this.refresh();
        });
      });
    }
    for (const extra of definition.extraButtons ?? []) {
      group.addExtraButton((button) => safely(() => extra(button)));
    }

    const list = definition.type === 'list' ? (definition as SettingDefinitionList) : null;
    if (list?.addItem) this.renderAddButton(groupEl, list.addItem, groupKey);

    const items = definition.items ?? [];
    const keys = uniqueKeys();
    items.forEach((item, index) => {
      const key = `${groupKey}/${keys(itemKey(item))}`;
      const setting =
        item.type === 'page'
          ? this.renderPageEntry(group, item)
          : this.renderRow(group, definition, item, index, groupKey);
      setting.settingEl.setAttribute(KEY_ATTRIBUTE, key);
      setting.settingEl.dataset['mycelGroup'] = groupKey;
      setting.settingEl.dataset['mycelRow'] = String(index);
      if (list) this.addListControls(setting, list, index, items.length, groupKey);
    });

    if (list && items.length === 0 && list.emptyState !== undefined) {
      const emptyEl = createChild(group.listEl, 'div', 'mycel-setting-empty');
      fill(emptyEl, list.emptyState);
    }
  }

  private renderAddButton(
    groupEl: HTMLElement,
    addItem: NonNullable<SettingDefinitionList['addItem']>,
    groupKey: string,
  ): void {
    const rowEl = createChild(groupEl, 'div', 'mycel-setting-add');
    const button = new ButtonComponent(rowEl);
    button.buttonEl.type = 'button';
    button.buttonEl.setAttribute(KEY_ATTRIBUTE, `${groupKey}/?add`);
    setIcon(createChild(button.buttonEl, 'span'), 'plus');
    createChild(button.buttonEl, 'span', { text: addItem.name });
    button.onClick(() => addItem.action(button.buttonEl));
  }

  private renderRow(
    group: SettingGroup,
    owner: SettingDefinitionGroup,
    definition: SettingDefinition,
    index: number,
    groupKey: string,
  ): Setting {
    const setting = new Setting(group.listEl);
    fill(setting.nameEl, definition.name);
    fill(setting.descEl, definition.desc ?? '');
    if (definition.action) this.makeClickable(setting, () => this.run(definition, setting, index));

    // Inhalt erst bauen, wenn die Zeile zum ersten Mal zu sehen ist: `render` darf sich darauf
    // verlassen, dass `visible` gilt.
    let mounted = false;
    const mount = () => {
      mounted = true;
      try {
        const cleanup = definition.control
          ? bindControl(this.tab, setting, definition.control)
          : definition.render?.(setting, group);
        if (typeof cleanup === 'function') this.cleanups.push(cleanup);
      } catch (error) {
        console.error(`Einstellung "${definition.name}" konnte nicht gezeichnet werden:`, error);
        setting.setErrorMessage(
          `Diese Einstellung konnte nicht angezeigt werden: ${String(error)}`,
        );
      }
    };
    this.refreshers.push(() => {
      const visible = evaluate(definition.visible, true);
      const query = this.queries.get(groupKey) ?? '';
      const matches =
        !owner.search ||
        query === '' ||
        !evaluate(definition.searchable, true) ||
        safely(() => owner.search!.match(definition, query)) !== false;
      setting.settingEl.hidden = !(visible && matches);
      if (visible && !mounted) mount();
      const disabled = definition.control?.disabled ?? definition.disabled;
      if (disabled !== undefined) setting.setDisabled(evaluate(disabled, false));
      if (definition.action) {
        setting.infoEl.setAttribute('aria-disabled', String(evaluate(definition.disabled, false)));
      }
    });
    return setting;
  }

  private run(definition: SettingDefinition, setting: Setting, index: number): void {
    if (evaluate(definition.disabled, false)) return;
    definition.action?.(setting.settingEl, index);
  }

  private renderPageEntry(group: SettingGroup, definition: SettingDefinitionPage): Setting {
    const setting = new Setting(group.listEl);
    const { settingEl, controlEl } = setting;
    settingEl.classList.add('mycel-setting-page-entry');
    settingEl.dataset['mycelPage'] = pageKey(definition);
    fill(setting.nameEl, definition.name);
    fill(setting.descEl, definition.desc ?? '');
    const value = new DisplayValueComponent(controlEl);
    setIcon(createChild(controlEl, 'span', 'mycel-setting-chevron'), 'chevron-right');
    this.makeClickable(setting, () => this.navigate(pageKey(definition)));
    this.refreshers.push(() => {
      settingEl.hidden = !evaluate(definition.visible, true);
      value.setValue(evaluate(definition.displayValue, ''));
      value.setStatus(evaluate(definition.status, null));
    });
    return setting;
  }

  /**
   * Die ganze Zeile reagiert auf Klicks, per Tastatur erreichbar ist ihr Textteil: So steckt kein
   * Knopf (etwa Entfernen) in einem anderen.
   */
  private makeClickable(setting: Setting, activate: () => void): void {
    const { settingEl, infoEl } = setting;
    settingEl.classList.add('mod-clickable');
    infoEl.setAttribute('role', 'button');
    infoEl.tabIndex = 0;
    settingEl.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (!target.closest(INTERACTIVE)) activate();
    });
    infoEl.addEventListener('keydown', (event) => {
      if (event.target !== infoEl || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      activate();
    });
  }

  /** Entfernen und Umsortieren; danach zeichnet der Tab neu. */
  private addListControls(
    setting: Setting,
    list: SettingDefinitionList,
    index: number,
    count: number,
    groupKey: string,
  ): void {
    const { onDelete, onReorder } = list;
    const { settingEl, infoEl } = setting;
    if (!onDelete && !onReorder) return;
    infoEl.tabIndex = 0;
    const move = (from: number, to: number) => {
      if (from === to || to < 0 || to >= count) return;
      onReorder?.(from, to);
      this.tab.update();
    };
    const remove = () => {
      onDelete?.(index);
      this.tab.update();
    };

    if (onReorder) {
      const handleEl = createElement(documentOf(settingEl), 'div', {
        cls: 'clickable-icon mycel-setting-handle',
        attr: {
          role: 'button',
          tabindex: 0,
          draggable: 'true',
          'aria-label': 'Verschieben: ziehen oder Pfeiltasten',
        },
      });
      setIcon(handleEl, 'chevrons-up-down');
      settingEl.prepend(handleEl);
      handleEl.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        move(index, event.key === 'ArrowUp' ? index - 1 : index + 1);
      });
      this.addDragAndDrop(settingEl, handleEl, index, groupKey, move);
    }

    if (onDelete) {
      setting.addExtraButton((button) => {
        button.setIcon('trash').setTooltip('Entfernen').onClick(remove);
        button.extraSettingsEl.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          remove();
        });
      });
      settingEl.addEventListener('keydown', (event) => {
        if (event.key !== 'Delete' && event.key !== 'Backspace') return;
        if ((event.target as Element).closest('input, select, textarea')) return;
        event.preventDefault();
        remove();
      });
    }
  }

  private addDragAndDrop(
    settingEl: HTMLElement,
    handleEl: HTMLElement,
    index: number,
    group: string,
    move: (from: number, to: number) => void,
  ): void {
    const clear = () => settingEl.classList.remove('mycel-drop-before', 'mycel-drop-after');
    /** Ob vor oder hinter diese Zeile eingefügt wird. */
    const after = (event: DragEvent) => {
      const box = settingEl.getBoundingClientRect();
      return event.clientY > box.top + box.height / 2;
    };
    handleEl.addEventListener('dragstart', (event) => {
      this.dragged = { group, index };
      event.dataTransfer?.setData('text/plain', String(index));
      event.dataTransfer?.setDragImage(settingEl, 0, 0);
    });
    handleEl.addEventListener('dragend', () => (this.dragged = null));
    settingEl.addEventListener('dragover', (event) => {
      if (this.dragged?.group !== group) return;
      event.preventDefault();
      clear();
      settingEl.classList.add(after(event) ? 'mycel-drop-after' : 'mycel-drop-before');
    });
    settingEl.addEventListener('dragleave', clear);
    settingEl.addEventListener('drop', (event) => {
      const from = this.dragged;
      clear();
      if (from?.group !== group) return;
      event.preventDefault();
      this.dragged = null;
      const slot = after(event) ? index + 1 : index;
      // Die Zeile verlässt zuerst ihren Platz; dahinter rückt alles um eins auf.
      move(from.index, slot > from.index ? slot - 1 : slot);
    });
  }

  private rememberFocus(): FocusMemory | null {
    const { containerEl } = this.tab;
    const active = documentOf(containerEl).activeElement as HTMLElement | null;
    if (!active || !containerEl.contains(active)) return null;
    const holder = active.closest<HTMLElement>(`[${KEY_ATTRIBUTE}]`);
    if (!holder) return null;
    const field = active.tagName === 'INPUT' || active.tagName === 'TEXTAREA';
    const input = field ? (active as HTMLInputElement) : null;
    // Zahlenfelder kennen keine Auswahl (`null`).
    const { selectionStart, selectionEnd } = input ?? {};
    return {
      key: holder.getAttribute(KEY_ATTRIBUTE)!,
      position: [...holder.querySelectorAll(FOCUSABLE)].indexOf(active),
      group: holder.dataset['mycelGroup'] ?? '',
      row: Number(holder.dataset['mycelRow'] ?? 0),
      value: input ? input.value : null,
      selection:
        typeof selectionStart === 'number' && typeof selectionEnd === 'number'
          ? [selectionStart, selectionEnd]
          : null,
    };
  }

  private restoreFocus(memory: FocusMemory | null): void {
    if (!memory) return;
    const holders = [...this.tab.containerEl.querySelectorAll<HTMLElement>(`[${KEY_ATTRIBUTE}]`)];
    let holder = holders.find((el) => el.getAttribute(KEY_ATTRIBUTE) === memory.key);
    let exact = true;
    if (!holder) {
      // Die Zeile ist weg (gelöscht): weiter bei der, die an ihre Stelle gerückt ist.
      const siblings = holders.filter((el) => el.dataset['mycelGroup'] === memory.group);
      holder = siblings[Math.min(memory.row, siblings.length - 1)];
      exact = false;
    }
    if (!holder) return;
    const focusable = [...holder.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const target = memory.position < 0 ? holder : (focusable[memory.position] ?? focusable[0]);
    if (!target) return;
    target.focus({ preventScroll: true });
    // Während des Tippens neu gezeichnet: Eingabe und Cursor bleiben, auch wenn abgelehnt.
    if (!exact || memory.value === null) return;
    const input = target as HTMLInputElement;
    if (input.type !== 'checkbox') input.value = memory.value;
    if (memory.selection) input.setSelectionRange(...memory.selection);
  }
}

/** Beschreibungen kommen als Fragment, das beim Einhängen leer wird; die Knoten merken wir uns. */
const fragmentNodes = new WeakMap<DocumentFragment, Node[]>();

function fill(el: HTMLElement, content: string | DocumentFragment): void {
  if (typeof content === 'string') {
    el.textContent = content;
    return;
  }
  let nodes = fragmentNodes.get(content);
  if (!nodes || content.childNodes.length > 0) {
    nodes = [...content.childNodes];
    fragmentNodes.set(content, nodes);
  }
  el.replaceChildren(...nodes);
}

function itemKey(item: SettingGroupItem): string {
  if (item.type === 'page') return pageKey(item);
  return item.id ?? item.control?.key ?? item.name;
}

function pageKey(page: SettingDefinitionPage): string {
  return page.id ?? page.name;
}

/** Macht gleiche Schlüssel unter Geschwistern eindeutig. */
function uniqueKeys(): (key: string) => string {
  const seen = new Map<string, number>();
  return (key) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n === 0 ? key : `${key}#${n}`;
  };
}

function isGroup(item: SettingDefinitionItem): item is SettingDefinitionGroup {
  return item.type === 'group' || item.type === 'list';
}

/** Alle Unterseiten einer Ebene, auch die in Gruppen und Listen. */
function pagesOf(items: readonly SettingDefinitionItem[]): SettingDefinitionPage[] {
  return items.flatMap((item) => {
    if (item.type === 'page') return [item];
    if (!isGroup(item)) return [];
    return (item.items ?? []).filter(
      (child): child is SettingDefinitionPage => child.type === 'page',
    );
  });
}

/** Ruft fremden Code; ein Fehler darin lässt den Rest der Seite stehen. */
function safely<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch (error) {
    console.error('Fehler in den Einstellungen eines Plugins:', error);
    return undefined;
  }
}

function evaluate<T>(value: Dynamic<T> | undefined, fallback: T): T {
  if (value === undefined) return fallback;
  if (typeof value !== 'function') return value;
  return safely(value as () => T) ?? fallback;
}
