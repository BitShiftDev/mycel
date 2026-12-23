import type { ExternalLibraries } from '../libraries/external-libraries';
import type { PdfDocumentProxy, PdfJsApi, PdfLoadingTask } from '../libraries/pdf-types';
import type { IconRegistry } from '../icons/icon-registry';
import { showNotice } from '../notice/notice';
import {
  anchorAt,
  clampPage,
  clampScale,
  CSS_UNITS,
  DEFAULT_ZOOM,
  fitScale,
  mostVisiblePage,
  nextZoomStep,
  visiblePages,
  type PageBox,
  type PdfZoom,
  type ScrollAnchor,
  type Size,
} from './pdf-layout';
import { PdfPageSlot } from './pdf-page';
import { quoteFrom, type PdfQuote, type PdfTextRange } from './pdf-quote';
import { PdfQuoteButton } from './pdf-quote-button';
import { PdfStatus } from './pdf-status';
import { PdfToolbar } from './pdf-toolbar';

/** Abstand um die Seiten, passend zu `.pdf-viewer` in `pdf.css`. */
const PAGE_MARGIN = 12;
/** So viele Seiten über und unter den gezeichneten behalten ihr Bild. */
const KEEP_PAGES = 3;

export interface PdfViewerOptions {
  readonly parentEl: HTMLElement;
  readonly libraries: ExternalLibraries;
  readonly icons?: IconRegistry | undefined;
  /** Liest die Datei; auch beim erneuten Versuch und nach Änderungen. */
  readonly read: () => Promise<ArrayBuffer>;
  /** Dateiname für Beschriftungen und Meldungen. */
  readonly name: () => string;
  readonly page?: number | undefined;
  readonly zoom?: PdfZoom | undefined;
  /** In einer Notiz oder Karte: Strg+Rad bleibt der Umgebung. */
  readonly embedded?: boolean;
  /** Link auf eine Seite zum Kopieren; ohne ihn fehlt der Knopf. */
  readonly pageLink?: (page: number) => string;
  /** Zitiert die markierte Stelle in einer Notiz; ohne sie fehlt der Knopf an der Markierung. */
  readonly quote?: (quote: PdfQuote) => Promise<void>;
  /** Öffnet die Datei in einem Tab auf dieser Seite; für Einbettungen. */
  readonly openInTab?: (page: number) => void;
  readonly onError?: (error: unknown) => void;
}

/**
 * Zeigt ein PDF mit PDF.js als fortlaufende Seiten mit auswählbarem Text (Bauplan 5, P4). Reines
 * DOM, gemeinsam für die PDF-Ansicht und Einbettungen. Gezeichnet werden nur Seiten in der Nähe
 * des sichtbaren Bereichs.
 */
export class PdfViewer {
  readonly containerEl: HTMLElement;
  readonly scrollEl: HTMLElement;
  private readonly pagesEl: HTMLElement;
  private readonly toolbar: PdfToolbar;
  private readonly status: PdfStatus;
  private readonly onError: (error: unknown) => void;
  private api: PdfJsApi | null = null;
  private document: PdfDocumentProxy | null = null;
  private task: PdfLoadingTask | null = null;
  private pendingTask: PdfLoadingTask | null = null;
  private slots: PdfPageSlot[] = [];
  private readonly drawn = new Set<PdfPageSlot>();
  private baseSize: Size = { width: 0, height: 0 };
  private currentZoom: PdfZoom;
  private currentScale = 1;
  private currentPage: number;
  /** Welche Stelle oben steht; überlebt Zoom, Neuladen und verdeckte Tabs. */
  private anchor: ScrollAnchor;
  /** Rollposition, die der Viewer selbst gesetzt hat; deren Ereignis ändert die Seite nicht. */
  private ownScrollTop = -1;
  private observedSize = '';
  /** Stelle aus einem Link, die beim nächsten Zeichnen ihrer Seite hervorgehoben wird. */
  private pendingMark: { readonly page: number; readonly range: PdfTextRange } | null = null;
  private readonly quoteButton: PdfQuoteButton | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private generation = 0;
  private destroyed = false;

  constructor(private readonly options: PdfViewerOptions) {
    this.onError =
      options.onError ?? ((error) => console.error('PDF konnte nicht dargestellt werden:', error));
    this.currentZoom = options.zoom ?? DEFAULT_ZOOM;
    this.currentPage = Math.max(1, options.page ?? 1);
    this.anchor = { index: this.currentPage - 1, offset: 0 };

    const owner = options.parentEl.ownerDocument;
    this.containerEl = owner.createElement('div');
    this.containerEl.className = 'pdf-container';
    this.toolbar = new PdfToolbar(owner, options.icons, {
      goToPage: (page) => this.goToPage(page),
      previousPage: () => this.previousPage(),
      nextPage: () => this.nextPage(),
      zoomIn: () => this.zoomIn(),
      zoomOut: () => this.zoomOut(),
      setZoom: (zoom) => this.setZoom(zoom),
      copyLink: options.pageLink ? () => void this.copyPageLink() : undefined,
      openInTab: options.openInTab ? () => options.openInTab?.(this.currentPage) : undefined,
    });
    const contentEl = owner.createElement('div');
    contentEl.className = 'pdf-content-container';
    this.scrollEl = owner.createElement('div');
    this.scrollEl.className = 'pdf-viewer-container';
    this.scrollEl.tabIndex = 0;
    this.scrollEl.setAttribute('aria-label', `Seiten von ${options.name()}`);
    this.pagesEl = owner.createElement('div');
    this.pagesEl.className = 'pdf-viewer';
    this.scrollEl.append(this.pagesEl);
    this.status = new PdfStatus(owner);
    contentEl.append(this.scrollEl, this.status.el);
    this.containerEl.append(this.toolbar.el, contentEl);
    options.parentEl.append(this.containerEl);

    this.scrollEl.addEventListener('scroll', () => this.onScroll(), { passive: true });
    this.containerEl.addEventListener('keydown', (event) => this.onKey(event));
    if (!options.embedded) {
      this.scrollEl.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    }
    if (options.quote) {
      this.quoteButton = new PdfQuoteButton(this.scrollEl, options.icons, {
        read: () => this.readQuote(),
        quote: () => void this.quoteSelection(),
      });
    }
    this.observeSize();
    this.refreshToolbar();
  }

  /** Die oberste großteils sichtbare Seite, ab 1; vor dem Laden die gewünschte. */
  get page(): number {
    return this.currentPage;
  }

  /** 0, solange nichts geladen ist. */
  get pageCount(): number {
    return this.slots.length;
  }

  get zoom(): PdfZoom {
    return this.currentZoom;
  }

  /** Aktueller Maßstab; 1 = 100 %. */
  get scale(): number {
    return this.currentScale;
  }

  /** Liest die Datei und zeigt sie; ein zweiter Aufruf lädt neu und behält die Stelle. */
  async load(): Promise<void> {
    if (this.destroyed) return;
    const generation = ++this.generation;
    const stale = () => generation !== this.generation;
    this.discard(this.pendingTask);
    this.pendingTask = null;
    if (!this.document) this.status.message('PDF wird geladen …');
    try {
      const api = await this.options.libraries.loadPdfJs();
      const data = await this.options.read();
      if (stale()) return;
      const task = await this.options.libraries.openPdf(
        // Eine Kopie: PDF.js reicht die Daten an den Worker weiter und leert den Puffer.
        new Uint8Array(data.slice(0)),
        this.containerEl.ownerDocument,
      );
      if (stale()) return this.discard(task);
      this.pendingTask = task;
      task.onPassword = (submit, reason) => {
        if (!stale()) {
          this.status.askPassword(reason === api.PasswordResponses.INCORRECT_PASSWORD, submit);
        }
      };
      const document = await task.promise;
      const first = await document.getPage(1);
      if (stale()) return;
      this.pendingTask = null;
      this.show(api, task, document, first.getViewport({ scale: CSS_UNITS }));
    } catch (error) {
      if (stale()) return;
      this.fail(error);
    }
  }

  goToPage(page: number): void {
    const next = this.document ? clampPage(page, this.pageCount) : Math.max(1, Math.round(page));
    this.currentPage = next;
    this.anchor = { index: next - 1, offset: 0 };
    this.restoreAnchor();
    this.refresh();
  }

  /** Springt zu einer zitierten Stelle und hebt sie hervor. */
  revealRange(page: number, range: PdfTextRange): void {
    for (const slot of this.slots) slot.clearMark();
    this.goToPage(page);
    this.pendingMark = { page: this.currentPage, range };
    this.markPending();
  }

  /** Zitiert, was gerade markiert ist. */
  async quoteSelection(): Promise<void> {
    const owner = this.containerEl.ownerDocument;
    const quote = this.readQuote();
    if (!quote) {
      showNotice(owner, 'Markiere zuerst eine Stelle im PDF.');
      return;
    }
    try {
      await this.options.quote?.(quote);
      owner.getSelection()?.removeAllRanges();
    } catch (error) {
      this.onError(error);
      showNotice(owner, 'Das Zitat ließ sich nicht einfügen.');
    }
  }

  nextPage(): void {
    this.goToPage(this.currentPage + 1);
  }

  previousPage(): void {
    this.goToPage(this.currentPage - 1);
  }

  setZoom(zoom: PdfZoom): void {
    this.currentZoom = typeof zoom === 'number' ? clampScale(zoom) : zoom;
    this.relayout();
  }

  zoomIn(): void {
    this.setZoom(nextZoomStep(this.currentScale, 1));
  }

  zoomOut(): void {
    this.setZoom(nextZoomStep(this.currentScale, -1));
  }

  /** Kopiert den Link auf die aktuelle Seite und sagt, was in der Zwischenablage liegt. */
  async copyPageLink(): Promise<void> {
    const link = this.options.pageLink?.(this.currentPage);
    if (!link) return;
    const owner = this.containerEl.ownerDocument;
    try {
      const clipboard = owner.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('Die Zwischenablage ist nicht erreichbar.');
      await clipboard.writeText(link);
      showNotice(owner, `Kopiert: ${link}`);
    } catch (error) {
      this.onError(error);
      showNotice(owner, `Der Link ließ sich nicht kopieren: ${link}`);
    }
  }

  focus(): void {
    this.scrollEl.focus({ preventScroll: true });
  }

  /** In einem anderen Fenster: Schriften und Beobachter gehören zum Dokument. */
  onDocumentChange(): void {
    this.observeSize();
    this.quoteButton?.onDocumentChange();
    void this.load();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.generation++;
    this.resizeObserver?.disconnect();
    this.quoteButton?.destroy();
    this.discard(this.pendingTask);
    this.pendingTask = null;
    this.releaseDocument();
    this.containerEl.remove();
  }

  private show(api: PdfJsApi, task: PdfLoadingTask, document: PdfDocumentProxy, size: Size): void {
    this.releaseDocument();
    this.api = api;
    this.task = task;
    this.document = document;
    this.baseSize = { width: size.width, height: size.height };
    const owner = this.containerEl.ownerDocument;
    this.slots = Array.from(
      { length: document.numPages },
      (_, index) =>
        new PdfPageSlot(
          owner,
          index + 1,
          this.baseSize,
          () => this.restoreAnchor(),
          this.onError,
          () => this.markPending(),
        ),
    );
    this.pagesEl.replaceChildren(...this.slots.map((slot) => slot.el));
    this.currentPage = clampPage(this.anchor.index + 1, this.pageCount);
    if (this.anchor.index !== this.currentPage - 1) {
      this.anchor = { index: this.currentPage - 1, offset: 0 };
    }
    this.status.clear();
    this.relayout();
  }

  private readQuote(): PdfQuote | null {
    const pages = [...this.drawn]
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map(({ pageNumber: page, texts }) => ({ page, texts }));
    return quoteFrom(this.containerEl.ownerDocument.getSelection(), pages);
  }

  private markPending(): void {
    const slot = this.pendingMark && this.slots[this.pendingMark.page - 1];
    if (!this.pendingMark || !slot || slot.texts.length === 0) return;
    const top = slot.mark(this.pendingMark.range);
    this.pendingMark = null;
    if (top === null) return;
    // Etwas Text darüber zeigt den Zusammenhang.
    this.anchor = { index: slot.pageNumber - 1, offset: Math.max(0, top - 0.12) };
    this.restoreAnchor();
    this.refresh();
  }

  private fail(error: unknown): void {
    this.discard(this.pendingTask);
    this.pendingTask = null;
    this.releaseDocument();
    this.refreshToolbar();
    this.onError(error);
    this.status.error(
      `„${this.options.name()}“ ließ sich nicht anzeigen. ${reasonFor(error)}`,
      () => void this.load(),
    );
  }

  private releaseDocument(): void {
    for (const slot of this.drawn) slot.release();
    this.drawn.clear();
    this.slots = [];
    this.pagesEl.replaceChildren();
    this.document = null;
    this.discard(this.task);
    this.task = null;
  }

  private discard(task: PdfLoadingTask | null): void {
    void task?.destroy().catch((error: unknown) => this.onError(error));
  }

  private observeSize(): void {
    this.resizeObserver?.disconnect();
    const view = this.containerEl.ownerDocument.defaultView as
      (Window & { ResizeObserver?: typeof ResizeObserver }) | null;
    if (!view?.ResizeObserver) return;
    this.resizeObserver = new view.ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(this.scrollEl);
  }

  private onResize(): void {
    const { clientWidth, clientHeight } = this.scrollEl;
    const size = `${clientWidth}x${clientHeight}`;
    if (size === this.observedSize) return;
    this.observedSize = size;
    // Verdeckte Tabs haben keine Größe; beim Wiederzeigen steht die Stelle wieder da.
    if (clientWidth > 0) this.relayout();
  }

  private relayout(): void {
    if (this.document) {
      this.currentScale = fitScale(
        this.currentZoom,
        this.baseSize,
        { width: this.scrollEl.clientWidth, height: this.scrollEl.clientHeight },
        PAGE_MARGIN,
      );
      for (const slot of this.slots) slot.setScale(this.currentScale);
      this.restoreAnchor();
    }
    this.refresh();
  }

  private readonly boxOf = (index: number): PageBox => {
    const el = this.slots[index]!.el;
    return { top: el.offsetTop, height: el.offsetHeight };
  };

  private restoreAnchor(): void {
    const slot = this.slots[this.anchor.index];
    if (!slot || this.scrollEl.clientHeight === 0) return;
    const box = this.boxOf(this.anchor.index);
    // Am Seitenanfang bleibt der Rand darüber sichtbar.
    const margin = this.anchor.offset === 0 ? PAGE_MARGIN : 0;
    this.scrollEl.scrollTop = box.top + this.anchor.offset * box.height - margin;
    this.ownScrollTop = this.scrollEl.scrollTop;
  }

  private onScroll(): void {
    const { scrollTop, clientHeight } = this.scrollEl;
    if (!this.document || clientHeight === 0) return;
    // Nach „zur Seite“ gilt diese Seite, auch wenn sie am Ende nicht bis oben rollen kann.
    if (Math.abs(scrollTop - this.ownScrollTop) >= 1) {
      this.ownScrollTop = -1;
      this.anchor = anchorAt(this.pageCount, this.boxOf, scrollTop);
      this.currentPage =
        mostVisiblePage(this.pageCount, this.boxOf, scrollTop, scrollTop + clientHeight) + 1;
    }
    this.refresh();
  }

  private refresh(): void {
    this.refreshToolbar();
    this.drawVisible();
  }

  private refreshToolbar(): void {
    this.toolbar.update({
      page: this.currentPage,
      pageCount: this.pageCount,
      zoom: this.currentZoom,
    });
  }

  private drawVisible(): void {
    const { api, document } = this;
    if (!api || !document) return;
    const current = this.currentPage - 1;
    let first = Math.max(0, current - 1);
    let last = Math.min(this.pageCount - 1, current + 1);
    const { scrollTop, clientHeight } = this.scrollEl;
    if (clientHeight > 0) {
      const [top, bottom] = visiblePages(
        this.pageCount,
        this.boxOf,
        scrollTop - clientHeight / 2,
        scrollTop + clientHeight * 1.5,
      );
      first = Math.min(first, top);
      last = Math.max(last, bottom);
    }
    const ratio = this.containerEl.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    for (const slot of this.drawn) {
      const index = slot.pageNumber - 1;
      if (index >= first - KEEP_PAGES && index <= last + KEEP_PAGES) continue;
      slot.release();
      this.drawn.delete(slot);
    }
    for (let index = first; index <= last; index++) {
      const slot = this.slots[index]!;
      this.drawn.add(slot);
      slot.render(api, document, ratio);
    }
  }

  private onWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const step = Math.max(-50, Math.min(50, event.deltaY));
    this.setZoom(this.currentScale * Math.exp(-step / 300));
  }

  /**
   * Tasten, solange der Fokus im Dokument oder auf der Werkzeugleiste liegt. Rollen mit Pfeilen
   * hoch/runter, Bild und Leertaste bleibt beim Browser.
   */
  private onKey(event: KeyboardEvent): void {
    const target = event.target as Element;
    if (event.defaultPrevented || event.altKey || target.matches('input, select, textarea')) return;
    const action = this.actionFor(event);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }

  private actionFor(event: KeyboardEvent): (() => void) | null {
    switch (event.key) {
      case '+':
      case '=':
        return () => this.zoomIn();
      case '-':
        return () => this.zoomOut();
      case '0':
        return () => this.setZoom(DEFAULT_ZOOM);
    }
    if (event.ctrlKey || event.metaKey || event.shiftKey) return null;
    // Ist die Seite breiter als der Bereich, rollen die Pfeile seitwärts.
    const wide = this.scrollEl.scrollWidth > this.scrollEl.clientWidth + 1;
    switch (event.key) {
      case 'ArrowLeft':
        return wide ? null : () => this.previousPage();
      case 'ArrowRight':
        return wide ? null : () => this.nextPage();
      case 'Home':
        return () => this.goToPage(1);
      case 'End':
        return () => this.goToPage(this.pageCount);
      default:
        return null;
    }
  }
}

/** Klartext zu den Fehlern von PDF.js. */
function reasonFor(error: unknown): string {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'InvalidPDFException') return 'Sie ist kein lesbares PDF oder beschädigt.';
  const message = error instanceof Error ? error.message : String(error);
  return message;
}
