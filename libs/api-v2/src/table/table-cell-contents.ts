import type { RenderedBlockContext } from '../editor/rendered-block';
import type { RenderChild } from '../markdown/post-processors';
import { renderCell } from './table-cell-text';

/** Was Zellen brauchen, um Formeln und Einbettungen zu zeigen. */
export type CellContext = Pick<RenderedBlockContext, 'renderer' | 'sourcePath'>;

const FILLED_LATER = '.math, .internal-embed';

/** Was an einer Zelle hängt, etwa die Adresse eines Bilds; es geht mit ihrem Inhalt. */
class CellOwner {
  private readonly children: RenderChild[] = [];
  private isReleased = false;

  addChild(child: RenderChild): void {
    child.load();
    if (this.isReleased) child.unload();
    else this.children.push(child);
  }

  release(): void {
    this.isReleased = true;
    for (const child of this.children.splice(0).reverse()) {
      try {
        child.unload();
      } catch (error) {
        console.error('Entladen in der Tabelle fehlgeschlagen:', error);
      }
    }
  }
}

/**
 * Der dargestellte Inhalt der Zellen einer Tabelle. Text steht sofort da; Formeln und Einbettungen
 * füllt derselbe Dienst wie in der Leseansicht. Post-Processor von Plugins laufen hier nicht: Sie
 * erwarten einen ganzen Abschnitt, und jede Zelle einzeln wäre bei großen Tabellen zu langsam.
 */
export class CellContents {
  private readonly owners = new Map<HTMLElement, CellOwner>();

  constructor(
    private readonly context: CellContext | undefined,
    /** Die Höhe der Zelle hat sich nachträglich geändert. */
    private readonly onResize: () => void,
  ) {}

  /** Zeigt den Text einer Zelle und liefert, was davon Fließtext ist. */
  show(display: HTMLElement, text: string): string {
    this.release(display);
    display.dataset['source'] = text;
    renderCell(display, text);
    if (!display.querySelector(FILLED_LATER)) return display.textContent;
    const prose = display.cloneNode(true) as HTMLElement;
    for (const el of prose.querySelectorAll(FILLED_LATER)) el.remove();
    this.fill(display);
    return prose.textContent;
  }

  /** Versucht Einbettungen noch einmal, deren Datei bisher fehlte. */
  retryMissing(): void {
    for (const display of [...this.owners.keys()]) {
      if (display.querySelector('.internal-embed.mod-empty')) {
        this.show(display, display.dataset['source'] ?? '');
      }
    }
  }

  clear(): void {
    for (const display of [...this.owners.keys()]) this.release(display);
  }

  private release(display: HTMLElement): void {
    this.owners.get(display)?.release();
    this.owners.delete(display);
  }

  private fill(display: HTMLElement): void {
    if (!this.context) {
      // Ohne Dienst, etwa auf einer Canvas-Karte, steht wenigstens der Name da.
      for (const embed of display.querySelectorAll('.internal-embed')) {
        embed.textContent = embed.getAttribute('src');
      }
      return;
    }
    const { renderer, sourcePath } = this.context;
    const owner = new CellOwner();
    this.owners.set(display, owner);
    void renderer
      .fillInline(display, sourcePath(), owner)
      .catch((error: unknown) => console.error('Zelle nicht darstellbar:', error))
      .finally(this.onResize);
  }
}
