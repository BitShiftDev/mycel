import type { IconRegistry } from '../icons/icon-registry';
import type { PdfQuote } from './pdf-quote';

export interface PdfQuoteButtonOptions {
  /** Die aktuelle Markierung, wenn sie im PDF liegt. */
  readonly read: () => PdfQuote | null;
  readonly quote: () => void;
}

/** Knopf „Zitieren“ unter der Markierung im PDF; er rollt mit der Seite. */
export class PdfQuoteButton {
  private readonly el: HTMLButtonElement;
  private document: Document;

  constructor(
    private readonly scrollEl: HTMLElement,
    icons: IconRegistry | undefined,
    private readonly options: PdfQuoteButtonOptions,
  ) {
    this.document = scrollEl.ownerDocument;
    this.el = this.document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'pdf-quote-button';
    this.el.hidden = true;
    this.el.title = 'Als Zitat mit Seitenzahl in die Notiz daneben einfügen';
    const icon = icons?.createElement(this.document, 'quote');
    if (icon) this.el.append(icon);
    this.el.append('Zitieren');
    // Sonst nähme der Klick die Markierung weg, bevor sie gelesen ist.
    this.el.addEventListener('pointerdown', (event) => event.preventDefault());
    this.el.addEventListener('mousedown', (event) => event.preventDefault());
    this.el.addEventListener('click', options.quote);
    scrollEl.append(this.el);
    this.listen();
  }

  onDocumentChange(): void {
    this.stopListening();
    this.document = this.scrollEl.ownerDocument;
    this.listen();
  }

  destroy(): void {
    this.stopListening();
    this.el.remove();
  }

  private listen(): void {
    this.document.addEventListener('selectionchange', this.hideIfEmpty);
    this.document.addEventListener('pointerup', this.update);
    this.document.addEventListener('keyup', this.update);
  }

  private stopListening(): void {
    this.document.removeEventListener('selectionchange', this.hideIfEmpty);
    this.document.removeEventListener('pointerup', this.update);
    this.document.removeEventListener('keyup', this.update);
  }

  private readonly hideIfEmpty = (): void => {
    if (this.document.getSelection()?.isCollapsed !== false) this.el.hidden = true;
  };

  /** Erst nach dem Loslassen: Während des Ziehens stünde der Knopf im Weg. */
  private readonly update = (): void => {
    const selection = this.document.getSelection();
    const isInside =
      selection !== null && !selection.isCollapsed && selection.containsNode(this.scrollEl, true);
    if (!isInside || this.options.read() === null) {
      this.el.hidden = true;
      return;
    }
    const rects = [...selection.getRangeAt(0).getClientRects()].filter(({ width }) => width > 0);
    const last = rects.at(-1);
    if (!last) return;
    const area = this.scrollEl.getBoundingClientRect();
    this.el.hidden = false;
    const right = last.right - area.left + this.scrollEl.scrollLeft;
    const left = Math.max(8, right - this.el.offsetWidth);
    this.el.style.left = `${left}px`;
    this.el.style.top = `${last.bottom - area.top + this.scrollEl.scrollTop + 6}px`;
  };
}
