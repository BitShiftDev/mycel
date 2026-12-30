import { deviceKind } from '@mycel/core';
import type { IconRegistry } from '../icons/icon-registry';
import type { Keymap } from '../keymap/keymap';
import { toDisposable, type Disposable } from '../lifecycle/disposable';

/** Wo gerendertes Markdown steht: Leseansicht, Blöcke der Live Preview, Seitenvorschau. */
const RENDERED = '.markdown-rendered';

/**
 * Wo ein Doppelklick schon etwas anderes tut: Links öffnen, Canvas-Karten bearbeiten bzw.
 * öffnen ihre Datei, und Bedienelemente reagieren selbst.
 */
const EXCLUDED = 'a, button, .canvas, .mycel-image-viewer';

/** Wo die Bilder liegen, zwischen denen die Ansicht mit ← und → blättert. */
const GALLERY = '.markdown-preview-view, .markdown-source-view, .hover-popover';

export interface ImageZoomOptions {
  readonly keymap: Keymap;
  readonly icons?: IconRegistry;
}

/** Die geöffnete Ansicht; der Rest steht im nachgeladenen Chunk. */
export interface OpenImageViewer {
  close(): void;
}

/**
 * Das Bild unter einem Doppelklick, wenn es vergrößert werden darf: ein geladenes `<img>` in
 * gerendertem Markdown, nicht in einem Link und nicht im Canvas.
 */
export function zoomableImage(target: EventTarget | null): HTMLImageElement | null {
  const el = target as Element | null;
  if (!el || el.tagName !== 'IMG' || !el.closest?.(RENDERED)) return null;
  if (el.closest(EXCLUDED)) return null;
  const img = el as HTMLImageElement;
  return img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null;
}

/** Alle vergrößerbaren Bilder um `img` herum, in der Reihenfolge des Dokuments. */
export function galleryOf(img: HTMLImageElement): HTMLImageElement[] {
  const root = img.closest(GALLERY) ?? img.closest(RENDERED);
  if (!root) return [img];
  const images = [...root.querySelectorAll('img')].filter((each) => zoomableImage(each) === each);
  return images.includes(img) ? images : [img];
}

/**
 * Vergrößert Bilder per Doppelklick (Bauplan 1, Grundsatz 5: bekannte Lücke des Vorbilds, dort
 * gibt es das nur über Plugins). Lauscht am Dokument, damit Leseansicht, Live Preview,
 * Einbettungen, Seitenvorschau und Popout-Fenster es ohne eigenen Code bekommen, und in der
 * Bubble-Phase, damit Plugins mit eigenem Doppelklick per `preventDefault()` Vorrang haben.
 *
 * Die Ansicht selbst lädt erst beim ersten Doppelklick nach (Startbundle).
 */
export class ImageZoom {
  private current: OpenImageViewer | null = null;
  private currentDocument: Document | null = null;

  constructor(private readonly options: ImageZoomOptions) {}

  get isOpen(): boolean {
    return this.current !== null;
  }

  /** Lauscht in einem Dokument, auch in Popout-Fenstern. */
  attach(document: Document): Disposable {
    const listener = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const img = zoomableImage(event.target);
      if (!img) return;
      event.preventDefault();
      // Der erste Klick kann eine Auswahl angefangen haben.
      img.ownerDocument.getSelection()?.removeAllRanges();
      void this.open(img).catch((error: unknown) =>
        console.error('Bildansicht nicht zu öffnen:', error),
      );
    };
    // Auf dem Handy vergrößert schon ein Tipp. Vorher setzte er sonst den Cursor in die Zeile des
    // Bilds, und an dessen Stelle stünde der Quelltext.
    const isMobile = deviceKind() !== 'desktop';
    const type = isMobile ? 'click' : 'dblclick';
    const keepCursor = (event: MouseEvent) => {
      if (!isMobile || !zoomableImage(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener(type, listener);
    document.addEventListener('mousedown', keepCursor, true);
    return toDisposable(() => {
      document.removeEventListener(type, listener);
      document.removeEventListener('mousedown', keepCursor, true);
      // Schließt der Vault oder das Fenster, geht die Ansicht darin mit.
      if (this.currentDocument === document) this.close();
    });
  }

  /** Öffnet die Ansicht für ein Bild; die übrigen Bilder der Notiz sind mit ← und → erreichbar. */
  async open(img: HTMLImageElement): Promise<void> {
    this.current?.close();
    const { openImageViewer } = await import('./image-viewer');
    const images = galleryOf(img);
    // Während des Nachladens kann das Bild verschwunden sein (Tab geschlossen).
    if (!img.isConnected) return;
    this.currentDocument = img.ownerDocument;
    this.current = openImageViewer({
      document: img.ownerDocument,
      keymap: this.options.keymap,
      icons: this.options.icons,
      images,
      index: images.indexOf(img),
      onClose: () => {
        this.current = null;
        this.currentDocument = null;
      },
    });
  }

  close(): void {
    this.current?.close();
  }
}
