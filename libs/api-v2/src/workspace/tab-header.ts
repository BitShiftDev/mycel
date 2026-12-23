import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';

/** Am Kopf eines Tabs, der im Pfad gerade ein Streifen ist. */
export const TRAIL_STRIP_CLASS = 'mod-trail-strip';
/** Am Kopf eines Tabs, der im sichtbaren Pfad als Spalte offen ist. */
export const TRAIL_COLUMN_CLASS = 'mod-trail-column';

/** Was ein Tab-Kopf zeigt. */
export interface TabHeaderState {
  readonly title: string;
  readonly icon: string;
  readonly viewType: string;
  readonly pinned: boolean;
  /** Der sichtbare Tab seiner Gruppe (`is-active`). */
  readonly current: boolean;
  /**
   * Rolle im Pfad: als Spalte offen oder als Streifen daneben. Ein Streifen braucht keinen Kopf in
   * der Leiste. `null` außerhalb eines Pfads.
   */
  readonly trail: 'column' | 'strip' | null;
  /** Der aktive Tab des Workspace (`mod-active`). */
  readonly active: boolean;
}

/**
 * Der Kopf eines Tabs (`.workspace-tab-header`) als reines DOM. Plugins greifen darauf zu und
 * ändern Icon oder Titel (`leaf.tabHeaderEl`, `tabHeaderInnerIconEl`; Bauplan 6.2, Stufe 3),
 * deshalb zeichnet ihn nicht Angular (Bauplan 4.1, Regel 3). Die Shell hängt ihn nur in ihre
 * Tab-Leiste und hört dort auf Klicks und Ziehen.
 *
 * Titel und Icon werden nur neu geschrieben, wenn sie sich ändern oder die View es ausdrücklich
 * verlangt. So bleibt, was ein Plugin darüber gesetzt hat, auch wenn sich sonst das Layout ändert.
 */
export class TabHeader {
  readonly el: HTMLElement;
  readonly innerEl: HTMLElement;
  readonly iconEl: HTMLElement;
  /** Knopf, damit der Tab per Tastatur erreichbar ist. */
  readonly titleEl: HTMLElement;
  readonly statusEl: HTMLElement;
  readonly closeEl: HTMLElement;
  private drawnTitle: string | null = null;
  private drawnIcon: string | null = null;
  private drawnPinned = false;

  constructor(
    document: Document,
    leafId: string,
    private readonly icons: IconRegistry | null = null,
  ) {
    const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
      const el = document.createElement(tag);
      el.className = className;
      return el;
    };
    this.el = element('div', 'workspace-tab-header');
    this.el.draggable = true;
    this.el.dataset['leafId'] = leafId;
    this.innerEl = element('div', 'workspace-tab-header-inner');
    this.iconEl = element('div', 'workspace-tab-header-inner-icon');
    this.iconEl.setAttribute('aria-hidden', 'true');
    const title = element('button', 'workspace-tab-header-inner-title');
    title.type = 'button';
    this.titleEl = title;
    this.statusEl = element('div', 'workspace-tab-header-status-container');
    const close = element('button', 'workspace-tab-header-inner-close-button');
    close.type = 'button';
    this.closeEl = close;
    const closeIcon = this.createIcon(document, 'x');
    if (closeIcon) close.append(closeIcon);
    this.innerEl.append(this.iconEl, this.titleEl, this.statusEl, this.closeEl);
    this.el.append(this.innerEl);
  }

  /** `redraw` schreibt Titel und Icon auch dann, wenn sie sich nicht geändert haben. */
  update(state: TabHeaderState, redraw = false): void {
    this.el.dataset['type'] = state.viewType;
    this.el.classList.toggle('is-active', state.current);
    this.el.classList.toggle('mod-active', state.active);
    this.el.classList.toggle('mod-pinned', state.pinned);
    this.el.classList.toggle(TRAIL_STRIP_CLASS, state.trail === 'strip');
    this.el.classList.toggle(TRAIL_COLUMN_CLASS, state.trail === 'column');
    if (state.current) this.titleEl.setAttribute('aria-current', 'page');
    else this.titleEl.removeAttribute('aria-current');

    if (redraw || state.title !== this.drawnTitle) {
      this.drawnTitle = state.title;
      this.titleEl.textContent = state.title;
      // Der Tooltip-Dienst zeigt den ganzen Titel; ein natives `title` gäbe zwei Tooltips.
      this.titleEl.setAttribute('aria-label', state.title);
      this.closeEl.setAttribute('aria-label', t('tabs.closeNamed', { title: state.title }));
    }
    // Der Quelltext zählt mit: `addIcon()` kann denselben Namen später neu belegen.
    const source = `${state.icon}\n${this.icons?.get(state.icon) ?? ''}`;
    if (redraw || source !== this.drawnIcon) {
      this.drawnIcon = source;
      const svg = this.createIcon(this.iconEl.ownerDocument, state.icon);
      this.iconEl.replaceChildren(...(svg ? [svg] : []));
    }
    if (state.pinned !== this.drawnPinned) {
      this.drawnPinned = state.pinned;
      this.statusEl.replaceChildren(...(state.pinned ? [this.createPin()] : []));
    }
  }

  private createPin(): HTMLElement {
    const document = this.el.ownerDocument;
    const pinEl = document.createElement('div');
    pinEl.className = 'workspace-tab-header-status-icon mod-pinned';
    pinEl.setAttribute('role', 'img');
    pinEl.setAttribute('aria-label', t('tabs.pinned'));
    const svg = this.createIcon(document, 'pin');
    if (svg) pinEl.append(svg);
    return pinEl;
  }

  private createIcon(document: Document, name: string): SVGSVGElement | null {
    return this.icons?.createElement(document, name, { placeholder: true }) ?? null;
  }
}
