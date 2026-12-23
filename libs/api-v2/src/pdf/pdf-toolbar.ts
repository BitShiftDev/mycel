import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';
import { parseZoom, type PdfZoom } from './pdf-layout';

const ZOOM_CHOICES: readonly (readonly [value: PdfZoom, label: string])[] = [
  ['page-width', t('pdf.pageWidth')],
  ['page-fit', t('pdf.wholePage')],
  ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((scale) => [scale, percent(scale)] as const),
];

export interface PdfToolbarActions {
  goToPage(page: number): void;
  previousPage(): void;
  nextPage(): void;
  zoomIn(): void;
  zoomOut(): void;
  setZoom(zoom: PdfZoom): void;
  /** Fehlt die Aktion, fehlt der Knopf. */
  readonly copyLink?: (() => void) | undefined;
  readonly openInTab?: (() => void) | undefined;
}

export interface PdfToolbarState {
  readonly page: number;
  /** 0, solange nichts geladen ist. */
  readonly pageCount: number;
  readonly zoom: PdfZoom;
}

/**
 * Sichtbare Werkzeuge über dem Dokument: Blättern, Seitenzahl, Zoom und ein Link auf die Seite.
 * Alles steht offen da statt hinter Menüs (Bauplan 1, Grundsatz 5).
 */
export class PdfToolbar {
  readonly el: HTMLElement;
  private readonly previousButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly pageInput: HTMLInputElement;
  private readonly countEl: HTMLElement;
  private readonly zoomSelect: HTMLSelectElement;
  private readonly customOption: HTMLOptionElement;
  private readonly controls: (HTMLButtonElement | HTMLInputElement | HTMLSelectElement)[] = [];
  private page = 1;
  /** Angefangene Eingabe im Seitenfeld, die kein Rollen überschreiben soll. */
  private typing = false;

  constructor(
    private readonly document: Document,
    private readonly icons: IconRegistry | undefined,
    actions: PdfToolbarActions,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'pdf-toolbar';
    this.el.setAttribute('role', 'toolbar');
    this.el.setAttribute('aria-label', t('pdf.tools'));

    this.previousButton = this.button('chevron-left', '‹', t('commands.pdfPreviousPage'), () =>
      actions.previousPage(),
    );
    this.pageInput = document.createElement('input');
    this.pageInput.type = 'text';
    this.pageInput.inputMode = 'numeric';
    this.pageInput.className = 'pdf-page-input';
    this.pageInput.setAttribute('aria-label', t('pdf.page'));
    this.pageInput.addEventListener('focus', () => this.pageInput.select());
    this.pageInput.addEventListener('input', () => (this.typing = true));
    this.pageInput.addEventListener('blur', () => (this.typing = false));
    this.pageInput.addEventListener('change', () => {
      this.typing = false;
      const page = Number.parseInt(this.pageInput.value, 10);
      if (Number.isNaN(page)) this.pageInput.value = String(this.page);
      else actions.goToPage(page);
    });
    this.controls.push(this.pageInput);
    this.countEl = document.createElement('span');
    this.countEl.className = 'pdf-page-count';
    this.nextButton = this.button('chevron-right', '›', t('commands.pdfNextPage'), () =>
      actions.nextPage(),
    );

    const spacer = document.createElement('div');
    spacer.className = 'pdf-toolbar-spacer';

    const zoomOut = this.button('zoom-out', '−', t('menu.zoomOut'), () => actions.zoomOut());
    this.zoomSelect = document.createElement('select');
    this.zoomSelect.className = 'dropdown pdf-zoom';
    this.zoomSelect.setAttribute('aria-label', t('menu.zoom'));
    for (const [value, label] of ZOOM_CHOICES) this.zoomSelect.append(this.option(value, label));
    this.customOption = this.option(1, '');
    this.customOption.hidden = true;
    this.zoomSelect.append(this.customOption);
    this.zoomSelect.addEventListener('change', () => {
      const value = this.zoomSelect.value;
      const zoom = parseZoom(value.startsWith('page-') ? value : Number(value));
      if (zoom !== null) actions.setZoom(zoom);
    });
    this.controls.push(this.zoomSelect);
    const zoomIn = this.button('zoom-in', '+', t('menu.zoomIn'), () => actions.zoomIn());

    this.el.append(
      this.previousButton,
      this.pageInput,
      this.countEl,
      this.nextButton,
      spacer,
      zoomOut,
      this.zoomSelect,
      zoomIn,
    );
    if (actions.copyLink) {
      this.el.append(this.button('link', '🔗', t('commands.pdfCopyLink'), actions.copyLink));
    }
    if (actions.openInTab) {
      this.el.append(this.button('arrow-up-right', '↗', t('menu.openInNewTab'), actions.openInTab));
    }
  }

  update(state: PdfToolbarState): void {
    const loaded = state.pageCount > 0;
    this.page = state.page;
    for (const control of this.controls) control.disabled = !loaded;
    this.previousButton.disabled = !loaded || state.page <= 1;
    this.nextButton.disabled = !loaded || state.page >= state.pageCount;
    if (!this.typing) this.pageInput.value = loaded ? String(state.page) : '';
    this.countEl.textContent = loaded ? t('pdf.ofPages', { count: state.pageCount }) : '';
    const value = String(state.zoom);
    const listed = ZOOM_CHOICES.some(([choice]) => String(choice) === value);
    this.customOption.hidden = listed;
    if (!listed && typeof state.zoom === 'number') {
      this.customOption.value = value;
      this.customOption.textContent = percent(state.zoom);
    }
    this.zoomSelect.value = value;
  }

  private option(value: PdfZoom, label: string): HTMLOptionElement {
    const option = this.document.createElement('option');
    option.value = String(value);
    option.textContent = label;
    return option;
  }

  private button(
    icon: string,
    fallback: string,
    label: string,
    run: () => void,
  ): HTMLButtonElement {
    const button = this.document.createElement('button');
    button.type = 'button';
    button.className = 'clickable-icon pdf-toolbar-button';
    button.setAttribute('aria-label', label);
    button.title = label;
    const svg = this.icons?.createElement(this.document, icon);
    if (svg) button.append(svg);
    else button.textContent = fallback;
    button.addEventListener('click', run);
    this.controls.push(button);
    return button;
  }
}

function percent(scale: number): string {
  return t('common.percent', { value: Math.round(scale * 100) });
}
