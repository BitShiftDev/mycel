import { convertPropertyValue, isListPropertyType, type PropertyType } from '@mycel/core';
import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';
import { Menu } from '../menu/menu';
import { propertyTypeInfo, SELECTABLE_PROPERTY_TYPES, type Properties } from './properties';
import { splitPropertyLinks } from './property-links';

/** Frontmatter als Objekt, wie `processFrontMatter` es verändert. */
export type FrontmatterData = Record<string, unknown>;

/** Ändert die Frontmatter einer Notiz; der Aufrufer schreibt das Ergebnis in den Text. */
export type FrontmatterUpdate = (frontmatter: FrontmatterData) => void;

/** Öffnet Links in Werten; der Editor kennt weder die Notiz noch den Workspace. */
export interface PropertyLinks {
  /** Klick oder Mittelklick auf ein `a.internal-link` mit `data-href`. */
  click(event: MouseEvent): void;
  /** Ob das Ziel existiert; sonst bekommt der Link `is-unresolved`. */
  resolves(linktext: string): boolean;
}

export interface PropertiesEditorOptions {
  readonly document: Document;
  readonly properties: Properties;
  readonly icons?: IconRegistry | null;
  /** Ohne bleiben Links Anzeige; Klicks wandern dann zum Elternelement (etwa der Leseansicht). */
  readonly links?: PropertyLinks | null;
  /** Wendet eine Änderung an; ohne Aufruf bleibt die Anzeige, wie sie ist. */
  readonly onChange: (update: FrontmatterUpdate) => void;
}

/** Welches Feld einer Zeile den Fokus hatte, damit er ein Neuzeichnen übersteht. */
interface FocusMark {
  readonly key: string;
  readonly part: 'key' | 'value';
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

let datalistCounter = 0;

/** Ob ein Wert zum Typ passt; sonst zeigt der Editor ihn als Text mit Hinweis. */
function fitsType(value: unknown, type: PropertyType): boolean {
  if (value === null || value === undefined) return true;
  if (isListPropertyType(type)) {
    return Array.isArray(value) || typeof value === 'string' || typeof value === 'number';
  }
  switch (type) {
    case 'number':
      return typeof value === 'number';
    case 'checkbox':
      return typeof value === 'boolean';
    case 'date':
      return typeof value === 'string' && DATE.test(value);
    case 'datetime':
      return typeof value === 'string' && (DATETIME.test(value) || DATE.test(value));
    default:
      return typeof value !== 'object' || value === null;
  }
}

/** Typen, deren Wert ein schlichtes Textfeld bearbeitet. */
function usesTextInput(type: PropertyType): boolean {
  if (isListPropertyType(type)) return false;
  return !['number', 'checkbox', 'date', 'datetime'].includes(type);
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value as string | number | boolean);
}

/** Setzt den Wert einer Eigenschaft, ohne ihre Position in der Frontmatter zu ändern. */
function setValue(name: string, value: unknown): FrontmatterUpdate {
  return (frontmatter) => {
    frontmatter[name] = value;
  };
}

/**
 * Benennt eine Eigenschaft um und behält ihre Position: Frontmatter soll nach dem Bearbeiten noch
 * so aussehen, wie der Nutzer sie angelegt hat.
 */
function renameKey(from: string, to: string): FrontmatterUpdate {
  return (frontmatter) => {
    const entries = Object.entries(frontmatter);
    for (const [key] of entries) delete frontmatter[key];
    for (const [key, value] of entries) frontmatter[key === from ? to : key] = value;
  };
}

/**
 * Editor für die Eigenschaften einer Notiz (Bauplan 5, P4: Properties), als reines DOM mit der
 * Klassenstruktur, die Themes und Plugins kennen (Bauplan 4.1, Regel 3; Bauplan 6.3):
 * `.metadata-container` mit `.metadata-properties-heading`, `.metadata-content`,
 * `.metadata-properties` und je Eigenschaft `.metadata-property` mit `.metadata-property-key`
 * und `.metadata-property-value`; Listen als `.multi-select-container` mit
 * `.multi-select-pill`.
 *
 * Der Editor kennt die Notiz nicht: Er zeigt, was {@link setProperties} bekommt, und meldet jede
 * Änderung als Funktion über die Frontmatter. Werte übernimmt er beim Verlassen eines Felds oder
 * mit Eingabe, nicht bei jedem Tastendruck, damit der Rückgängig-Verlauf des Editors ganze Werte
 * enthält.
 */
export class PropertiesEditor {
  readonly containerEl: HTMLElement;
  private readonly propertiesEl: HTMLElement;
  private readonly datalistEl: HTMLDataListElement;
  private readonly document: Document;
  private readonly properties: Properties;
  private readonly icons: IconRegistry | null;
  private readonly links: PropertyLinks | null;
  private readonly onChange: (update: FrontmatterUpdate) => void;
  private data: FrontmatterData = {};
  private rendered = '';
  /** Eine neue Zeile, deren Name noch fehlt; sie steht noch nicht in der Frontmatter. */
  private pending = false;
  private readOnly = false;

  constructor(options: PropertiesEditorOptions) {
    this.document = options.document;
    this.properties = options.properties;
    this.icons = options.icons ?? null;
    this.links = options.links ?? null;
    this.onChange = options.onChange;

    const doc = this.document;
    this.containerEl = doc.createElement('div');
    this.containerEl.className = 'metadata-container';
    this.containerEl.tabIndex = -1;

    const heading = doc.createElement('div');
    heading.className = 'metadata-properties-heading';
    heading.tabIndex = 0;
    heading.setAttribute('role', 'button');
    const indicator = doc.createElement('div');
    indicator.className = 'collapse-indicator collapse-icon';
    this.appendIcon(indicator, 'chevron-down');
    const title = doc.createElement('div');
    title.className = 'metadata-properties-title';
    title.textContent = t('properties.title');
    heading.append(indicator, title);
    heading.addEventListener('click', () => this.toggleCollapsed());
    heading.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.toggleCollapsed();
      }
    });

    const content = doc.createElement('div');
    content.className = 'metadata-content';
    this.propertiesEl = doc.createElement('div');
    this.propertiesEl.className = 'metadata-properties';
    const addButton = doc.createElement('div');
    addButton.className = 'metadata-add-button text-icon-button';
    addButton.tabIndex = 0;
    addButton.setAttribute('role', 'button');
    this.appendIcon(addButton, 'plus', 'text-button-icon');
    const addLabel = doc.createElement('span');
    addLabel.className = 'text-button-label';
    addLabel.textContent = t('commands.addProperty');
    addButton.append(addLabel);
    addButton.addEventListener('click', () => this.addProperty());
    addButton.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.addProperty();
      }
    });
    this.datalistEl = doc.createElement('datalist');
    this.datalistEl.id = `mycel-property-names-${++datalistCounter}`;
    content.append(this.propertiesEl, addButton, this.datalistEl);
    this.containerEl.append(heading, content);
  }

  /** Ob die Liste zugeklappt ist (`is-collapsed`). */
  get collapsed(): boolean {
    return this.containerEl.classList.contains('is-collapsed');
  }

  /** Zeigt die Eigenschaften; gleiche Daten zeichnen nichts neu, damit der Fokus bleibt. */
  setProperties(data: FrontmatterData | null): void {
    this.data = data ?? {};
    const json = JSON.stringify(this.data);
    if (json === this.rendered) return;
    this.rendered = json;
    this.render();
  }

  /** Zeichnet neu, etwa nachdem sich festgelegte Typen geändert haben. */
  refresh(): void {
    this.rendered = '';
    this.setProperties(this.data);
  }

  /** Ohne Bearbeiten, etwa wenn die View keine Datei hat. */
  setReadOnly(readOnly: boolean): void {
    if (readOnly === this.readOnly) return;
    this.readOnly = readOnly;
    this.containerEl.classList.toggle('is-read-only', readOnly);
    this.render();
  }

  /** Legt eine leere Zeile an und setzt den Fokus in ihren Namen (Befehl „Eigenschaft hinzufügen“). */
  addProperty(): void {
    if (this.readOnly) return;
    this.containerEl.classList.remove('is-collapsed');
    this.pending = true;
    this.render();
    this.propertiesEl
      .querySelector<HTMLInputElement>('.metadata-property.is-pending .metadata-property-key-input')
      ?.focus();
  }

  /** Setzt den Fokus in die erste Zeile oder auf „Eigenschaft hinzufügen“. */
  focus(): void {
    const first = this.containerEl.querySelector<HTMLElement>(
      '.metadata-property-key-input, .metadata-add-button',
    );
    first?.focus();
  }

  private toggleCollapsed(): void {
    this.containerEl.classList.toggle('is-collapsed');
  }

  private render(): void {
    const focus = this.focusMark();
    this.updateDatalist();
    const rows = Object.entries(this.data).map(([key, value]) => this.renderRow(key, value));
    if (this.pending) rows.push(this.renderPendingRow());
    this.propertiesEl.replaceChildren(...rows);
    this.containerEl.dataset['propertyCount'] = String(Object.keys(this.data).length);
    if (focus) this.restoreFocus(focus);
  }

  private focusMark(): FocusMark | null {
    const active = this.document.activeElement;
    if (!active || !this.propertiesEl.contains(active)) return null;
    const row = active.closest<HTMLElement>('.metadata-property');
    const key = row?.dataset['propertyKey'];
    if (key === undefined) return null;
    return { key, part: active.closest('.metadata-property-key') ? 'key' : 'value' };
  }

  private restoreFocus(mark: FocusMark): void {
    for (const row of this.propertiesEl.querySelectorAll<HTMLElement>('.metadata-property')) {
      if (row.dataset['propertyKey'] !== mark.key) continue;
      const selector =
        mark.part === 'key'
          ? '.metadata-property-key-input'
          : '.metadata-property-value input, .metadata-property-value [contenteditable]';
      row.querySelector<HTMLElement>(selector)?.focus();
      return;
    }
  }

  private updateDatalist(): void {
    const names = [...this.properties.all().values()]
      .filter((info) => !Object.hasOwn(this.data, info.name))
      .map((info) => info.name)
      .sort((a, b) => a.localeCompare(b));
    this.datalistEl.replaceChildren(
      ...names.map((name) => {
        const option = this.document.createElement('option');
        option.value = name;
        return option;
      }),
    );
  }

  private renderRow(key: string, value: unknown): HTMLElement {
    const type = this.properties.typeOf(key, value);
    const row = this.createRow(key, type);
    const keyInput = row.querySelector<HTMLInputElement>('.metadata-property-key-input');
    keyInput?.addEventListener('change', () => this.commitKey(key, keyInput.value));

    const valueEl = this.document.createElement('div');
    valueEl.className = 'metadata-property-value';
    if (fitsType(value, type)) {
      valueEl.append(this.renderWidget(key, value, type));
      if (usesTextInput(type)) this.showLinks(valueEl, textOf(value));
    } else {
      // Ein Wert, der nicht zum Typ passt, bleibt lesbar und änderbar, statt verloren zu gehen.
      valueEl.classList.add('is-invalid');
      valueEl.title = t('properties.wrongType', { type: propertyTypeInfo(type).name });
      valueEl.append(this.textInput(key, value));
    }
    row.append(valueEl);
    return row;
  }

  private renderPendingRow(): HTMLElement {
    const row = this.createRow('', 'text');
    row.classList.add('is-pending');
    const keyInput = row.querySelector<HTMLInputElement>('.metadata-property-key-input');
    if (keyInput) {
      keyInput.placeholder = t('properties.name');
      const finish = () => this.commitPending(keyInput.value);
      keyInput.addEventListener('change', finish);
      keyInput.addEventListener('blur', finish);
      keyInput.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        keyInput.value = '';
        this.commitPending('');
      });
    }
    const valueEl = this.document.createElement('div');
    valueEl.className = 'metadata-property-value';
    row.append(valueEl);
    return row;
  }

  private createRow(key: string, type: PropertyType): HTMLElement {
    const doc = this.document;
    const row = doc.createElement('div');
    row.className = 'metadata-property';
    row.tabIndex = -1;
    row.dataset['propertyKey'] = key;
    row.dataset['propertyType'] = type;

    const keyEl = doc.createElement('div');
    keyEl.className = 'metadata-property-key';
    const info = propertyTypeInfo(type);
    const iconEl = doc.createElement('span');
    iconEl.className = 'metadata-property-icon clickable-icon';
    iconEl.setAttribute('aria-label', t('properties.typeNamed', { type: info.name }));
    iconEl.title = t('properties.typeNamed', { type: info.name });
    this.appendIcon(iconEl, info.icon);
    if (key !== '' && !this.readOnly) {
      iconEl.tabIndex = 0;
      iconEl.setAttribute('role', 'button');
      iconEl.addEventListener('click', (event) => this.showMenu(key, event));
      iconEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const rect = iconEl.getBoundingClientRect();
          this.showMenu(key, { x: rect.left, y: rect.bottom });
        }
      });
    }
    const keyInput = doc.createElement('input');
    keyInput.className = 'metadata-property-key-input';
    keyInput.type = 'text';
    keyInput.value = key;
    keyInput.autocomplete = 'off';
    keyInput.spellcheck = false;
    keyInput.readOnly = this.readOnly;
    keyInput.setAttribute('aria-label', t('properties.nameLabel'));
    keyInput.setAttribute('list', this.datalistEl.id);
    keyInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        keyInput.blur();
      }
    });
    keyEl.append(iconEl, keyInput);
    row.append(keyEl);
    return row;
  }

  private renderWidget(key: string, value: unknown, type: PropertyType): HTMLElement {
    if (isListPropertyType(type)) return this.listInput(key, value, type);
    switch (type) {
      case 'number':
        return this.numberInput(key, value);
      case 'checkbox':
        return this.checkboxInput(key, value);
      case 'date':
        return this.dateInput(key, value, 'date');
      case 'datetime':
        return this.dateInput(key, value, 'datetime');
      default:
        return this.textInput(key, value);
    }
  }

  private textInput(key: string, value: unknown): HTMLInputElement {
    const input = this.input('text', 'metadata-input metadata-input-text');
    input.value = textOf(value);
    input.placeholder = t('properties.empty');
    input.addEventListener('change', () => {
      const text = input.value.trim();
      this.update(setValue(key, text === '' ? null : text));
    });
    return input;
  }

  private numberInput(key: string, value: unknown): HTMLInputElement {
    const input = this.input('number', 'metadata-input metadata-input-number');
    input.value = textOf(value);
    input.placeholder = t('properties.empty');
    input.addEventListener('change', () => {
      const number = input.value.trim() === '' ? NaN : Number(input.value);
      this.update(setValue(key, Number.isFinite(number) ? number : null));
    });
    return input;
  }

  private checkboxInput(key: string, value: unknown): HTMLInputElement {
    const input = this.input('checkbox', 'metadata-input-checkbox');
    input.checked = value === true;
    input.addEventListener('change', () => this.update(setValue(key, input.checked)));
    return input;
  }

  private dateInput(key: string, value: unknown, type: 'date' | 'datetime'): HTMLInputElement {
    const datetime = type === 'datetime';
    const input = this.input(
      datetime ? 'datetime-local' : 'date',
      `metadata-input metadata-input-text ${datetime ? 'mod-datetime' : 'mod-date'}`,
    );
    input.value = datetime ? textOf(convertPropertyValue(value, 'datetime')) : textOf(value);
    input.addEventListener('change', () => {
      this.update(setValue(key, input.value === '' ? null : input.value));
    });
    return input;
  }

  private listInput(key: string, value: unknown, type: PropertyType): HTMLElement {
    const doc = this.document;
    const items = (convertPropertyValue(value, type) as string[] | null) ?? [];
    const container = doc.createElement('div');
    container.className = 'multi-select-container';
    const commit = (next: string[]) => this.update(setValue(key, next.length > 0 ? next : null));

    items.forEach((item, index) => {
      const pill = doc.createElement('div');
      pill.className = 'multi-select-pill';
      pill.tabIndex = 0;
      const content = doc.createElement('div');
      content.className = 'multi-select-pill-content';
      this.appendText(content, item);
      const remove = doc.createElement('div');
      remove.className = 'multi-select-pill-remove-button clickable-icon';
      remove.setAttribute('aria-label', t('properties.removeItem', { item }));
      this.appendIcon(remove, 'x');
      const removeItem = () => commit(items.filter((_, i) => i !== index));
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!this.readOnly) removeItem();
      });
      pill.addEventListener('keydown', (event) => {
        // Rücktaste und Entf auf einem Link in der Pille entfernen nicht die ganze Pille.
        if (event.target !== pill) return;
        if ((event.key === 'Backspace' || event.key === 'Delete') && !this.readOnly) {
          event.preventDefault();
          removeItem();
        }
      });
      pill.append(content);
      if (!this.readOnly) pill.append(remove);
      container.append(pill);
    });

    // Eingabe legt einen Eintrag an und bleibt im Feld, damit weitere folgen können.
    const input = this.input('text', 'multi-select-input', false);
    input.placeholder = items.length === 0 ? t('properties.empty') : '';
    const add = () => {
      const added = input.value
        .split(',')
        .map((item) => (type === 'tags' ? item.trim().replace(/^#/, '') : item.trim()))
        .filter((item) => item !== '' && !items.includes(item));
      input.value = '';
      if (added.length > 0) commit([...items, ...added]);
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        add();
      } else if (event.key === 'Backspace' && input.value === '' && items.length > 0) {
        event.preventDefault();
        commit(items.slice(0, -1));
      }
    });
    input.addEventListener('blur', add);
    container.append(input);
    container.addEventListener('click', (event) => {
      if (event.target === container) input.focus();
    });
    return container;
  }

  /**
   * Legt über ein Textfeld mit Wiki-Links eine Anzeige, die die Links ohne Klammern und
   * anklickbar zeigt, wie die Leseansicht. Das Feld bleibt darunter und fokussierbar; mit dem
   * Fokus darin steht der Quelltext da (CSS in `properties.css`). Ein Klick neben einen Link
   * setzt den Fokus ins Feld, damit Bearbeiten so leicht bleibt wie ohne Links.
   */
  private showLinks(valueEl: HTMLElement, text: string): void {
    if (!splitPropertyLinks(text)) return;
    const input = valueEl.querySelector<HTMLInputElement>(':scope > input');
    const display = this.document.createElement('div');
    display.className = 'metadata-link-display';
    this.appendText(display, text);
    display.addEventListener('mousedown', (event) => {
      const target = event.target as Element | null;
      if (target?.closest('a.internal-link') || !input || input.disabled) return;
      // Sonst nähme die Anzeige den Fokus, der gleich wieder verschwinden würde.
      event.preventDefault();
      input.focus();
    });
    valueEl.classList.add('has-links');
    valueEl.append(display);
  }

  /** Text mit Wiki-Links als Textknoten und `a.internal-link`, sonst nur Text. */
  private appendText(parent: HTMLElement, text: string): void {
    const parts = splitPropertyLinks(text);
    if (!parts) {
      parent.textContent = text;
      return;
    }
    for (const part of parts) {
      parent.append(
        part.kind === 'text'
          ? this.document.createTextNode(part.text)
          : this.createLink(part.linktext, part.display),
      );
    }
  }

  private createLink(linktext: string, display: string): HTMLAnchorElement {
    const link = this.document.createElement('a');
    link.className = 'internal-link';
    link.dataset['href'] = linktext;
    link.href = linktext;
    link.textContent = display;
    link.draggable = false;
    if (this.links && !this.links.resolves(linktext)) link.classList.add('is-unresolved');
    const open = (event: MouseEvent) => {
      // Ohne Handler übernimmt das Elternelement (Leseansicht); navigieren darf das Fenster nie.
      event.preventDefault();
      if (!this.links) return;
      event.stopPropagation();
      this.links.click(event);
    };
    link.addEventListener('click', open);
    link.addEventListener('auxclick', (event) => {
      if (event.button === 1) open(event);
    });
    return link;
  }

  private input(
    type: string,
    className: string,
    blurOnEnter = type !== 'checkbox',
  ): HTMLInputElement {
    const input = this.document.createElement('input');
    input.type = type;
    input.className = className;
    input.disabled = this.readOnly;
    input.spellcheck = type === 'text';
    if (blurOnEnter) {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          input.blur();
        }
      });
    }
    return input;
  }

  private commitKey(from: string, value: string): void {
    const to = value.trim();
    if (to === from) return;
    if (to === '') {
      this.update((frontmatter) => {
        delete frontmatter[from];
      });
      return;
    }
    if (Object.keys(this.data).some((key) => key !== from && key === to)) {
      // Doppelte Namen gibt es in YAML nicht; die Zeile behält ihren alten Namen.
      this.refresh();
      return;
    }
    this.update(renameKey(from, to));
  }

  private commitPending(value: string): void {
    if (!this.pending) return;
    this.pending = false;
    const name = value.trim();
    if (name === '' || Object.hasOwn(this.data, name)) {
      this.render();
      return;
    }
    const type = this.properties.typeOf(name);
    this.update(setValue(name, type === 'checkbox' ? false : null));
    // Danach in den Wert der neuen Zeile, sobald sie gezeichnet ist.
    queueMicrotask(() => {
      for (const row of this.propertiesEl.querySelectorAll<HTMLElement>('.metadata-property')) {
        if (row.dataset['propertyKey'] !== name) continue;
        row.querySelector<HTMLElement>('.metadata-property-value input')?.focus();
      }
    });
  }

  private showMenu(key: string, at: MouseEvent | { x: number; y: number }): void {
    const menu = new Menu(this.icons ?? undefined);
    const current = this.properties.typeOf(key, this.data[key]);
    const changeable = this.properties.canChangeType(key);
    menu.addItem({ title: t('properties.type'), label: true, onClick: () => undefined });
    for (const info of SELECTABLE_PROPERTY_TYPES) {
      menu.addItem({
        title: info.name,
        icon: info.icon,
        checked: info.type === current,
        disabled: !changeable,
        onClick: () => this.changeType(key, info.type),
      });
    }
    menu.addSeparator();
    this.properties.contributeMenu(menu, [key], 'property-editor');
    menu.addSeparator();
    menu.addItem({
      title: t('common.remove'),
      icon: 'trash-2',
      warning: true,
      onClick: () =>
        this.update((frontmatter) => {
          delete frontmatter[key];
        }),
    });
    menu.showAtPosition({ x: at.x, y: at.y }, this.document);
  }

  private changeType(key: string, type: PropertyType): void {
    const value = this.data[key];
    void this.properties
      .setType(key, type)
      .catch((error: unknown) => console.error('Typ ließ sich nicht speichern:', error));
    const converted = convertPropertyValue(value, type);
    if (JSON.stringify(converted) !== JSON.stringify(value ?? null)) {
      this.update(setValue(key, converted));
    } else {
      this.refresh();
    }
  }

  private update(update: FrontmatterUpdate): void {
    if (this.readOnly) return;
    this.onChange(update);
  }

  private appendIcon(parent: HTMLElement, name: string, className?: string): void {
    const svg = this.icons?.createElement(this.document, name);
    if (!svg) return;
    if (className) svg.classList.add(className);
    parent.append(svg);
  }
}
