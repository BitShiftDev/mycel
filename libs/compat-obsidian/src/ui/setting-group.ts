import { currentWorkbench } from '../api/app-context';
import { createChild, createElement, setContent } from '../dom/create-element';
import { ExtraButtonComponent, SearchComponent } from './components';
import { Setting } from './setting';

/**
 * Eine Gruppe von Einstellungszeilen mit Überschrift (seit API 1.11). `listEl` nimmt die Zeilen
 * auf; Suche und Zusatzknöpfe sitzen rechts in der Überschrift.
 */
export class SettingGroup {
  listEl: HTMLElement;
  #groupEl: HTMLElement;
  #headingEl: HTMLElement;
  #headingTitleEl: HTMLElement;
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): der Platz für Knöpfe rechts in der Überschrift; Smart
   * Connections hängt dort eigene ein.
   */
  controlEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.#groupEl = createChild(containerEl, 'div', 'setting-group');
    this.#headingEl = createChild(this.#groupEl, 'div', 'setting-item setting-item-heading');
    this.#headingTitleEl = createChild(this.#headingEl, 'div', 'setting-item-name');
    this.controlEl = createChild(this.#headingEl, 'div', 'setting-item-control');
    this.#headingEl.hidden = true;
    this.listEl = createChild(this.#groupEl, 'div', 'setting-items');
  }

  setHeading(text: string | DocumentFragment): this {
    setContent(this.#headingTitleEl, text);
    this.#headingEl.hidden = false;
    return this;
  }

  addClass(...classes: string[]): this {
    this.#groupEl.classList.add(...classes);
    return this;
  }

  addSetting(cb: (setting: Setting) => void): this {
    cb(new Setting(this.listEl));
    return this;
  }

  addSearch(cb: (component: SearchComponent) => unknown): this {
    this.#headingEl.hidden = false;
    cb(new SearchComponent(this.controlEl));
    return this;
  }

  addExtraButton(cb: (component: ExtraButtonComponent) => unknown): this {
    this.#headingEl.hidden = false;
    cb(new ExtraButtonComponent(this.controlEl));
    return this;
  }
}

/**
 * Basisklasse für Unterseiten eines Einstellungs-Tabs (seit API 1.13). Plugins leiten davon ab
 * und füllen `containerEl` in `display()`; geöffnet wird die Seite über eine Definition mit
 * `page` (`declarative-settings.ts`).
 */
export abstract class SettingPage {
  rootEl: HTMLElement;
  titlebarEl: HTMLElement;
  containerEl: HTMLElement;
  title = '';

  constructor() {
    const { document } = currentWorkbench();
    this.rootEl = createElement(document, 'div', 'setting-page');
    this.titlebarEl = createChild(this.rootEl, 'div', 'setting-page-titlebar');
    this.containerEl = createChild(this.rootEl, 'div', 'setting-page-content');
  }

  abstract display(): void;

  hide(): void {
    this.containerEl.replaceChildren();
  }
}
