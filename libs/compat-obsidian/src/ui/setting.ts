import { setIcon } from '../api/icons';
import { createChild, setContent } from '../dom/create-element';
import {
  type BaseComponent,
  ButtonComponent,
  ColorComponent,
  DisplayValueComponent,
  DropdownComponent,
  ExtraButtonComponent,
  MomentFormatComponent,
  ProgressBarComponent,
  SearchComponent,
  SliderComponent,
  TextAreaComponent,
  TextComponent,
  ToggleComponent,
} from './components';

/**
 * Eine Zeile im Einstellungsdialog mit Name, Beschreibung und Bedienelementen. Strukturklassen
 * `setting-item`, `setting-item-info`, `setting-item-name`, `setting-item-description` und
 * `setting-item-control` wie von Themes erwartet (Bauplan 6.3).
 */
export class Setting {
  settingEl: HTMLElement;
  infoEl: HTMLElement;
  nameEl: HTMLElement;
  descEl: HTMLElement;
  controlEl: HTMLElement;
  components: BaseComponent[] = [];
  errorEl: HTMLElement | null = null;

  constructor(containerEl: HTMLElement) {
    this.settingEl = createChild(containerEl, 'div', 'setting-item');
    this.infoEl = createChild(this.settingEl, 'div', 'setting-item-info');
    this.nameEl = createChild(this.infoEl, 'div', 'setting-item-name');
    this.descEl = createChild(this.infoEl, 'div', 'setting-item-description');
    this.controlEl = createChild(this.settingEl, 'div', 'setting-item-control');
  }

  setName(name: string | DocumentFragment): this {
    setContent(this.nameEl, name);
    return this;
  }

  setDesc(desc: string | DocumentFragment): this {
    setContent(this.descEl, desc);
    return this;
  }

  setClass(cls: string): this {
    this.settingEl.classList.add(cls);
    return this;
  }

  setTooltip(tooltip: string): this {
    this.nameEl.setAttribute('aria-label', tooltip);
    return this;
  }

  setHeading(): this {
    this.settingEl.classList.add('setting-item-heading');
    return this;
  }

  setDisabled(disabled: boolean): this {
    this.settingEl.classList.toggle('is-disabled', disabled);
    for (const component of this.components) component.setDisabled(disabled);
    return this;
  }

  /** Inoffiziell (Stufe 3): blendet die Zeile ein oder aus; Excalidraw nutzt es im Exportdialog. */
  setVisibility(visible: boolean): this {
    this.settingEl.style.display = visible ? '' : 'none';
    return this;
  }

  /** Zeigt eine Fehlermeldung unter der Beschreibung; `null` entfernt sie. */
  setErrorMessage(message: string | null): this {
    if (message === null) {
      this.errorEl?.remove();
      this.errorEl = null;
    } else {
      this.errorEl ??= createChild(this.infoEl, 'div', 'setting-item-error');
      this.errorEl.textContent = message;
    }
    this.settingEl.classList.toggle('mod-error', message !== null);
    return this;
  }

  addButton(cb: (component: ButtonComponent) => unknown): this {
    return addTo(this, new ButtonComponent(this.controlEl), cb);
  }

  addExtraButton(cb: (component: ExtraButtonComponent) => unknown): this {
    return addTo(this, new ExtraButtonComponent(this.controlEl), cb);
  }

  addToggle(cb: (component: ToggleComponent) => unknown): this {
    return addTo(this, new ToggleComponent(this.controlEl), cb);
  }

  addText(cb: (component: TextComponent) => unknown): this {
    return addTo(this, new TextComponent(this.controlEl), cb);
  }

  addTextArea(cb: (component: TextAreaComponent) => unknown): this {
    return addTo(this, new TextAreaComponent(this.controlEl), cb);
  }

  addDropdown(cb: (component: DropdownComponent) => unknown): this {
    return addTo(this, new DropdownComponent(this.controlEl), cb);
  }

  addSlider(cb: (component: SliderComponent) => unknown): this {
    return addTo(this, new SliderComponent(this.controlEl), cb);
  }

  addComponent<T extends BaseComponent>(cb: (el: HTMLElement) => T): this {
    this.components.push(cb(this.controlEl));
    return this;
  }

  addSearch(cb: (component: SearchComponent) => unknown): this {
    return addTo(this, new SearchComponent(this.controlEl), cb);
  }

  addMomentFormat(cb: (component: MomentFormatComponent) => unknown): this {
    return addTo(this, new MomentFormatComponent(this.controlEl), cb);
  }

  addColorPicker(cb: (component: ColorComponent) => unknown): this {
    return addTo(this, new ColorComponent(this.controlEl), cb);
  }

  addProgressBar(cb: (component: ProgressBarComponent) => unknown): this {
    return addTo(this, new ProgressBarComponent(this.controlEl), cb);
  }

  addDisplayValue(cb: (component: DisplayValueComponent) => unknown): this {
    cb(new DisplayValueComponent(this.controlEl));
    return this;
  }

  then(cb: (setting: this) => unknown): this {
    cb(this);
    return this;
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): Die ganze Zeile führt zu einer weiteren Seite; rechts
   * steht dafür ein Pfeil (Importer).
   */
  setNavigable(callback: (event: MouseEvent) => unknown): this {
    this.settingEl.classList.add('mod-navigable');
    const icon = createChild(this.controlEl, 'div', 'setting-item-chevron');
    setIcon(icon, 'chevron-right');
    this.settingEl.addEventListener('click', (event) => {
      // Knöpfe und Felder in der Zeile behalten ihre eigene Wirkung.
      const target = event.target as Element | null;
      const control = target?.closest?.('button, input, select, textarea, a');
      if (!control || !this.settingEl.contains(control)) callback(event);
    });
    return this;
  }

  /** Entfernt alle Bedienelemente. */
  clear(): this {
    this.controlEl.replaceChildren();
    this.components = [];
    return this;
  }
}

/** Außerhalb der Klasse, damit Unterklassen in Plugins sie nicht überschreiben. */
function addTo<S extends Setting, T extends BaseComponent>(
  setting: S,
  component: T,
  cb: (component: T) => unknown,
): S {
  setting.components.push(component);
  cb(component);
  return setting;
}
