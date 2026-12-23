import { t } from '@mycel/i18n';
import type { PdfDocumentProxy, PdfJsApi, PdfPageProxy } from '../libraries/pdf-types';
import { CSS_UNITS, outputScale, type Size } from './pdf-layout';
import { rangeBoxes, type PdfTextRange } from './pdf-quote';

interface Running {
  readonly key: string;
  cancel(): void;
}

/**
 * Eine Seite im Stapel: `.page > .canvasWrapper + .textLayer`, wie Themes es aus PDF.js kennen.
 * Sie steht von Anfang an in richtiger Größe da und zeichnet erst, wenn sie gebraucht wird.
 */
export class PdfPageSlot {
  readonly el: HTMLElement;
  private readonly wrapperEl: HTMLElement;
  private textEl: HTMLElement | null = null;
  private currentTexts: readonly HTMLElement[] = [];
  private markEl: HTMLElement | null = null;
  private proxy: PdfPageProxy | null = null;
  private scale = 1;
  private shownKey: string | null = null;
  private running: Running | null = null;

  constructor(
    document: Document,
    readonly pageNumber: number,
    /** Größe bei 100 %; bis die Seite gelesen ist, die der ersten. */
    private size: Size,
    private readonly onResize: () => void,
    private readonly onError: (error: unknown) => void,
    private readonly onShown: () => void = () => {},
  ) {
    this.el = document.createElement('div');
    this.el.className = 'page';
    this.el.dataset['pageNumber'] = String(pageNumber);
    this.el.setAttribute('role', 'region');
    this.el.setAttribute('aria-label', t('search.page', { page: pageNumber }));
    this.wrapperEl = document.createElement('div');
    this.wrapperEl.className = 'canvasWrapper';
    this.el.append(this.wrapperEl);
  }

  /** Textstücke der gezeichneten Seite; leer, solange sie nicht gezeichnet ist. */
  get texts(): readonly HTMLElement[] {
    return this.currentTexts;
  }

  /**
   * Hebt eine Stelle hervor und liefert ihren oberen Rand als Anteil der Seitenhöhe; `null`, wenn
   * es sie nicht gibt, etwa weil sich das PDF geändert hat.
   */
  mark(range: PdfTextRange): number | null {
    this.clearMark();
    const boxes = rangeBoxes(this.el, this.currentTexts, range);
    if (boxes.length === 0) return null;
    const document = this.el.ownerDocument;
    const markEl = document.createElement('div');
    markEl.className = 'pdf-quote-mark';
    for (const box of boxes) {
      const el = document.createElement('div');
      for (const [side, value] of Object.entries(box)) {
        el.style.setProperty(side, `${value * 100}%`);
      }
      markEl.append(el);
    }
    this.wrapperEl.after(markEl);
    this.markEl = markEl;
    return Math.min(...boxes.map(({ top }) => top));
  }

  clearMark(): void {
    this.markEl?.remove();
    this.markEl = null;
  }

  setScale(scale: number): void {
    this.scale = scale;
    const style = this.el.style;
    style.width = `${Math.floor(this.size.width * scale)}px`;
    style.height = `${Math.floor(this.size.height * scale)}px`;
    // PDF.js rechnet die Textebene aus diesen Variablen.
    const viewScale = scale * CSS_UNITS;
    const unit = this.proxy?.getViewport({ scale: 1 }).userUnit ?? 1;
    style.setProperty('--scale-factor', String(viewScale));
    style.setProperty('--user-unit', String(unit));
    style.setProperty('--total-scale-factor', String(viewScale * unit));
  }

  /** Zeichnet Bild und Textebene im aktuellen Maßstab, falls nicht schon geschehen. */
  render(api: PdfJsApi, document: PdfDocumentProxy, devicePixelRatio: number): void {
    const key = `${this.scale}:${devicePixelRatio}`;
    if (this.running?.key === key || (!this.running && this.shownKey === key)) return;
    this.running?.cancel();
    let cancelled = false;
    const stops: (() => void)[] = [];
    const running: Running = {
      key,
      cancel: () => {
        cancelled = true;
        for (const stop of stops) stop();
      },
    };
    this.running = running;
    const draw = async () => {
      const page = this.proxy ?? (await document.getPage(this.pageNumber));
      if (cancelled) return;
      this.proxy = page;
      if (this.adoptSize(page)) {
        // Der neue Maßstab derselben Seite braucht eine neue Größe, aber keinen neuen Lauf.
        this.setScale(this.scale);
        this.onResize();
        if (cancelled) return;
      }
      const viewport = page.getViewport({ scale: this.scale * CSS_UNITS });
      const owner = this.el.ownerDocument;
      const ratio = outputScale(viewport, devicePixelRatio);
      const canvas = owner.createElement('canvas');
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.setAttribute('aria-hidden', 'true');
      const task = page.render({
        canvas,
        viewport,
        transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
      });
      stops.push(() => task.cancel());
      const textEl = owner.createElement('div');
      textEl.className = 'textLayer';
      const layer = new api.TextLayer({
        textContentSource: page.streamTextContent({ includeMarkedContent: true }),
        container: textEl,
        viewport,
      });
      stops.push(() => layer.cancel());
      await Promise.all([task.promise, layer.render()]);
      if (cancelled) return;
      this.show(canvas, textEl);
      this.currentTexts = layer.textDivs;
      this.shownKey = key;
      this.onShown();
    };
    void draw()
      .catch((error: unknown) => {
        if (cancelled) return;
        this.showError();
        this.onError(error);
      })
      .finally(() => {
        if (this.running === running) this.running = null;
      });
  }

  /** Gibt Zeichenfläche und Textebene frei; die Seite behält ihre Größe. */
  release(): void {
    this.running?.cancel();
    this.running = null;
    if (this.shownKey === null && !this.textEl) return;
    this.shownKey = null;
    for (const canvas of this.wrapperEl.querySelectorAll('canvas')) canvas.width = 0;
    this.wrapperEl.replaceChildren();
    this.textEl?.remove();
    this.textEl = null;
    this.currentTexts = [];
    this.proxy?.cleanup();
  }

  private adoptSize(page: PdfPageProxy): boolean {
    const { width, height } = page.getViewport({ scale: CSS_UNITS });
    if (Math.abs(width - this.size.width) < 0.5 && Math.abs(height - this.size.height) < 0.5) {
      return false;
    }
    this.size = { width, height };
    return true;
  }

  private show(canvas: HTMLCanvasElement, textEl: HTMLElement): void {
    this.el.classList.remove('mod-error');
    this.wrapperEl.replaceChildren(canvas);
    const owner = this.el.ownerDocument;
    // Fängt Markierungen ab, die über den Text hinaus ins Leere gezogen werden.
    const end = owner.createElement('div');
    end.className = 'endOfContent';
    textEl.append(end);
    textEl.addEventListener('pointerdown', () => {
      textEl.classList.add('selecting');
      owner.addEventListener('pointerup', () => textEl.classList.remove('selecting'), {
        once: true,
      });
    });
    this.textEl?.remove();
    this.textEl = textEl;
    this.el.append(textEl);
  }

  private showError(): void {
    this.shownKey = null;
    this.el.classList.add('mod-error');
    const message = this.el.ownerDocument.createElement('p');
    message.className = 'pdf-page-error';
    message.textContent = t('pdf.pageFailed', { page: this.pageNumber });
    this.wrapperEl.replaceChildren(message);
  }
}
