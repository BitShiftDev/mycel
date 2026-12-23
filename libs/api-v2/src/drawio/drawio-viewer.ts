import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';
import { clampScale, nextZoomStep } from '../pdf/pdf-layout';
import { readDrawio, type DrawioPage } from './drawio-file';
import { renderDrawio, type DrawioDrawing } from './drawio-render';

/** Maßstab; `fit` passt das Diagramm in die Breite ein, vergrößert es aber nicht. */
export type DrawioZoom = number | 'fit';

export interface DrawioViewerOptions {
  readonly parentEl: HTMLElement;
  readonly icons?: IconRegistry | undefined;
  /** Dateiname für Beschriftungen und Meldungen. */
  readonly name: () => string;
  /** Name der Seite, die zuerst zu sehen ist; ohne Treffer die erste. */
  readonly page?: string | undefined;
  readonly zoom?: DrawioZoom | undefined;
  /** In einer Notiz oder Karte: Strg+Rad bleibt der Umgebung. */
  readonly embedded?: boolean;
  /** Knopf rechts, etwa zum Bearbeiten in draw.io; ohne ihn fehlt er. */
  readonly open?: { readonly label: string; readonly run: () => void } | undefined;
  readonly onError?: (error: unknown) => void;
}

/**
 * Zeigt ein `.drawio`-Diagramm zum Ansehen. Reines DOM, gemeinsam für die Ansicht und
 * Einbettungen. Die Seite ist wie bei PDFs immer weiß, weil die Farben dafür gewählt sind.
 */
export class DrawioViewer {
  readonly containerEl: HTMLElement;
  private readonly scrollEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly pageSelect: HTMLSelectElement;
  private readonly zoomLabel: HTMLElement;
  private readonly controls: HTMLButtonElement[] = [];
  private pages: readonly DrawioPage[] = [];
  private drawing: DrawioDrawing | null = null;
  private currentPage: string | undefined;
  private currentZoom: DrawioZoom;
  private generation = 0;

  constructor(private readonly options: DrawioViewerOptions) {
    this.currentPage = options.page;
    this.currentZoom = options.zoom ?? 'fit';
    const owner = options.parentEl.ownerDocument;
    const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => {
      const el = owner.createElement(tag);
      el.className = className;
      return el;
    };
    // Dieselben Klassen wie beim PDF: Themes und Mycel gestalten beide Leisten gemeinsam.
    this.containerEl = create('div', 'pdf-container drawio-container');
    const toolbar = create('div', 'pdf-toolbar');
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', t('drawio.tools'));
    this.pageSelect = create('select', 'dropdown pdf-zoom');
    this.pageSelect.setAttribute('aria-label', t('pdf.page'));
    this.pageSelect.addEventListener('change', () => this.showPage(this.pageSelect.value));
    this.zoomLabel = create('span', 'pdf-page-count');
    toolbar.append(
      this.pageSelect,
      create('div', 'pdf-toolbar-spacer'),
      this.button('zoom-out', t('menu.zoomOut'), () => this.zoomBy(-1)),
      this.zoomLabel,
      this.button('zoom-in', t('menu.zoomIn'), () => this.zoomBy(1)),
      this.button('maximize', t('drawio.fitWidth'), () => this.setZoom('fit')),
    );
    const { open } = options;
    if (open) toolbar.append(this.button('external-link', open.label, open.run));

    this.scrollEl = create('div', 'drawio-scroll');
    this.scrollEl.tabIndex = 0;
    this.scrollEl.setAttribute('role', 'region');
    this.scrollEl.setAttribute('aria-label', t('drawio.diagramNamed', { name: options.name() }));
    this.statusEl = create('p', 'drawio-status');
    this.statusEl.hidden = true;
    this.containerEl.append(toolbar, this.statusEl, this.scrollEl);
    options.parentEl.append(this.containerEl);
    this.containerEl.addEventListener('keydown', (event) => this.onKey(event));
    if (!options.embedded) {
      this.scrollEl.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    }
    this.refresh();
  }

  get page(): string | undefined {
    return this.currentPage;
  }

  get zoom(): DrawioZoom {
    return this.currentZoom;
  }

  /** Zeigt diesen Dateiinhalt; Seite und Maßstab bleiben, wenn es die Seite noch gibt. */
  async setText(text: string): Promise<void> {
    const generation = ++this.generation;
    const owner = this.containerEl.ownerDocument;
    try {
      const pages = await readDrawio(text, owner);
      if (generation !== this.generation) return;
      this.pages = pages;
      this.pageSelect.replaceChildren(
        ...pages.map(({ name }) => {
          const option = owner.createElement('option');
          option.value = name;
          option.textContent = name;
          return option;
        }),
      );
      this.showPage(this.currentPage);
    } catch (error) {
      if (generation === this.generation) this.fail(error);
    }
  }

  showPage(name: string | undefined): void {
    const page = this.pages.find((each) => each.name === name) ?? this.pages[0];
    if (!page) return;
    try {
      this.drawing = renderDrawio(page, this.containerEl.ownerDocument);
    } catch (error) {
      this.fail(error);
      return;
    }
    this.currentPage = page.name;
    this.pageSelect.value = page.name;
    this.drawing.svg.setAttribute('aria-label', page.name);
    this.scrollEl.replaceChildren(this.drawing.svg);
    const { unknownShapes } = this.drawing;
    this.statusEl.classList.remove('mod-error');
    this.statusEl.hidden = unknownShapes.length === 0;
    this.statusEl.textContent = t('drawio.unknownShapes', { shapes: unknownShapes.join(', ') });
    this.refresh();
  }

  setZoom(zoom: DrawioZoom): void {
    this.currentZoom = zoom === 'fit' ? zoom : clampScale(zoom);
    this.refresh();
  }

  focus(): void {
    this.scrollEl.focus({ preventScroll: true });
  }

  destroy(): void {
    this.generation++;
    this.containerEl.remove();
  }

  private fail(error: unknown): void {
    (this.options.onError ?? console.error)(error);
    this.pages = [];
    this.drawing = null;
    this.scrollEl.replaceChildren();
    this.statusEl.hidden = false;
    this.statusEl.classList.add('mod-error');
    const reason = error instanceof Error ? error.message : String(error);
    this.statusEl.textContent = t('common.showFailed', { name: this.options.name(), reason });
    this.refresh();
  }

  /** Maßstab, in dem das Diagramm gerade zu sehen ist. */
  private get scale(): number {
    if (this.currentZoom !== 'fit') return this.currentZoom;
    const width = this.drawing?.svg.getBoundingClientRect().width ?? 0;
    return width > 0 ? width / this.drawing!.width : 1;
  }

  private zoomBy(direction: 1 | -1): void {
    this.setZoom(nextZoomStep(this.scale, direction));
  }

  private refresh(): void {
    const { drawing, currentZoom } = this;
    this.pageSelect.hidden = this.pages.length < 2;
    for (const control of this.controls) control.disabled = drawing === null;
    this.zoomLabel.textContent =
      currentZoom === 'fit'
        ? t('drawio.fitted')
        : t('common.percent', { value: Math.round(currentZoom * 100) });
    if (!drawing) return;
    const { style } = drawing.svg;
    style.width = `${drawing.width * (currentZoom === 'fit' ? 1 : currentZoom)}px`;
    style.maxWidth = currentZoom === 'fit' ? '100%' : 'none';
    style.height = 'auto';
  }

  private onWheel(event: WheelEvent): void {
    if ((!event.ctrlKey && !event.metaKey) || !this.drawing) return;
    event.preventDefault();
    const step = Math.max(-50, Math.min(50, event.deltaY));
    this.setZoom(this.scale * Math.exp(-step / 300));
  }

  private onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || (event.target as Element).matches('select')) {
      return;
    }
    const actions: Readonly<Record<string, () => void>> = {
      '+': () => this.zoomBy(1),
      '=': () => this.zoomBy(1),
      '-': () => this.zoomBy(-1),
      '0': () => this.setZoom('fit'),
    };
    const action = actions[event.key];
    if (!action || !this.drawing) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }

  private button(icon: string, label: string, run: () => void): HTMLButtonElement {
    const owner = this.options.parentEl.ownerDocument;
    const button = owner.createElement('button');
    button.type = 'button';
    button.className = 'clickable-icon pdf-toolbar-button';
    button.setAttribute('aria-label', label);
    button.title = label;
    const svg = this.options.icons?.createElement(owner, icon);
    if (svg) button.append(svg);
    else button.textContent = label;
    button.addEventListener('click', run);
    // Auch eine unlesbare Datei lässt sich noch im Standardprogramm öffnen.
    if (icon !== 'external-link') this.controls.push(button);
    return button;
  }
}
