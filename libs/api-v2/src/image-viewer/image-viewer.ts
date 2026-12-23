import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from '../modal/modal-frame';
import {
  ZOOM_STEP,
  clampPan,
  fitScale,
  fitted,
  formatScale,
  panBy,
  toggleZoom,
  wheelFactor,
  zoomTo,
  type ImageTransform,
  type Point,
  type Size,
} from './image-view-model';
import type { OpenImageViewer } from './image-zoom';

export interface ImageViewerOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  readonly icons?: IconRegistry | undefined;
  /** Die Bilder der Notiz; ← und → blättern zwischen ihnen. */
  readonly images: readonly HTMLImageElement[];
  readonly index: number;
  readonly onClose?: () => void;
}

/** Ab so vielen Pixeln Bewegung ist ein Druck ein Ziehen und kein Klick mehr. */
const DRAG_THRESHOLD = 4;

/** Name für Titel und Leiste: Alt-Text, sonst der Dateiname aus der Adresse. */
export function imageName(img: HTMLImageElement): string {
  const alt = img.getAttribute('alt')?.trim();
  if (alt) return alt;
  const src = img.currentSrc || img.src;
  try {
    const path = new URL(src).pathname;
    const name = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1));
    if (name) return name;
  } catch {
    // Keine gültige Adresse: unten der allgemeine Name.
  }
  return t('imageViewer.image');
}

/**
 * Bildansicht über dem ganzen Fenster: eingepasst geöffnet, Mausrad und Knöpfe zoomen um den
 * Zeiger bzw. die Mitte, Ziehen verschiebt, Doppelklick wechselt zwischen eingepasst und 100 %.
 * Reines DOM mit eigenen Klassen (`.mycel-image-viewer`), im Rahmen der Dialoge (`ModalFrame`):
 * Escape schließt, App-Kürzel greifen nicht hindurch, der Fokus kehrt zurück.
 *
 * Bewusst anders als ein Dialog: Werkzeuge stehen sichtbar in einer Leiste mit Kürzeln im
 * Tooltip, ein Klick neben das Bild schließt, und mehrere Bilder einer Notiz sind ohne Schließen
 * erreichbar (Bauplan 1, Grundsatz 5).
 */
export class ImageViewer implements OpenImageViewer {
  readonly frame: ModalFrame;
  readonly stageEl: HTMLElement;
  readonly imageEl: HTMLImageElement;
  readonly toolbarEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly countEl: HTMLElement | null = null;
  private readonly scaleButton: HTMLButtonElement;
  private readonly previousButton: HTMLButtonElement | null = null;
  private readonly nextButton: HTMLButtonElement | null = null;
  private readonly document: Document;
  private readonly images: readonly HTMLImageElement[];
  private index: number;
  private size: Size = { width: 1, height: 1 };
  private transform: ImageTransform = { scale: 1, x: 0, y: 0 };
  /** Solange niemand gezoomt hat, passt die Ansicht das Bild bei jeder Größenänderung neu ein. */
  private fitMode = true;
  private drag: { start: Point; from: ImageTransform; moved: boolean; pointer: number } | null =
    null;
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly options: ImageViewerOptions) {
    const { document } = options;
    this.document = document;
    this.images = options.images;
    this.index = Math.max(0, Math.min(options.images.length - 1, options.index));
    this.frame = new ModalFrame({
      document,
      keymap: options.keymap,
      className: 'mycel-image-viewer',
      onCloseRequest: () => this.close(),
    });
    const root = this.frame.modalEl;

    this.stageEl = document.createElement('div');
    this.stageEl.className = 'mycel-image-viewer-stage';
    this.imageEl = document.createElement('img');
    this.imageEl.className = 'mycel-image-viewer-image';
    this.imageEl.draggable = false;
    this.stageEl.append(this.imageEl);

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'mycel-image-viewer-toolbar';
    this.toolbarEl.setAttribute('role', 'toolbar');
    this.toolbarEl.setAttribute('aria-label', t('imageViewer.tools'));
    if (this.images.length > 1) {
      this.previousButton = this.button('chevron-left', '‹', t('imageViewer.previous'), () =>
        this.go(-1),
      );
      this.countEl = document.createElement('span');
      this.countEl.className = 'mycel-image-viewer-count';
      this.nextButton = this.button('chevron-right', '›', t('imageViewer.next'), () => this.go(1));
      this.toolbarEl.append(this.previousButton, this.countEl, this.nextButton, this.separator());
    }
    this.nameEl = document.createElement('span');
    this.nameEl.className = 'mycel-image-viewer-name';
    this.scaleButton = document.createElement('button');
    this.scaleButton.type = 'button';
    this.scaleButton.className = 'mycel-image-viewer-scale';
    this.scaleButton.setAttribute('aria-label', t('imageViewer.toggleSize'));
    this.scaleButton.dataset['tooltipPosition'] = 'top';
    this.scaleButton.addEventListener('click', () => this.toggleCenter());
    this.toolbarEl.append(
      this.nameEl,
      this.separator(),
      this.button('zoom-out', '−', t('imageViewer.zoomOut'), () => this.zoomBy(1 / ZOOM_STEP)),
      this.scaleButton,
      this.button('zoom-in', '+', t('imageViewer.zoomIn'), () => this.zoomBy(ZOOM_STEP)),
      this.button('maximize', '⤢', t('imageViewer.fit'), () => this.fit()),
      this.separator(),
      this.button('x', '×', `${t('common.close')} (Esc)`, () => this.close()),
    );
    root.append(this.stageEl, this.toolbarEl);

    this.listen();
    this.registerKeys();
  }

  /** Öffnet die Ansicht mit dem Bild aus den Optionen. */
  open(): this {
    this.frame.open();
    this.show(this.index);
    return this;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  get currentIndex(): number {
    return this.index;
  }

  get currentTransform(): ImageTransform {
    return this.transform;
  }

  close(): void {
    if (!this.frame.isOpen) return;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.frame.close();
    this.options.onClose?.();
  }

  /** Zeigt das Bild an `index`, eingepasst. */
  show(index: number): void {
    this.index = (index + this.images.length) % this.images.length;
    const source = this.images[this.index]!;
    const name = imageName(source);
    this.size = { width: source.naturalWidth || 1, height: source.naturalHeight || 1 };
    this.imageEl.src = source.currentSrc || source.src;
    this.imageEl.alt = source.alt;
    this.imageEl.style.width = `${this.size.width}px`;
    this.imageEl.style.height = `${this.size.height}px`;
    this.nameEl.textContent = name;
    this.frame.modalEl.setAttribute('aria-label', t('imageViewer.titleNamed', { name }));
    if (this.countEl)
      this.countEl.textContent = t('imageViewer.position', {
        index: this.index + 1,
        total: this.images.length,
      });
    this.fit();
  }

  go(delta: number): void {
    if (this.images.length > 1) this.show(this.index + delta);
  }

  fit(): void {
    this.fitMode = true;
    this.apply(fitted(this.size, this.viewport()));
  }

  /** Zoomt um `factor`, um `anchor` oder die Mitte des Sichtbereichs. */
  zoomBy(factor: number, anchor?: Point): void {
    this.zoomToScale(this.transform.scale * factor, anchor);
  }

  zoomToScale(scale: number, anchor?: Point): void {
    const viewport = this.viewport();
    const point = anchor ?? { x: viewport.width / 2, y: viewport.height / 2 };
    this.fitMode = false;
    this.apply(zoomTo(this.transform, scale, point, this.size, viewport));
  }

  /** 100 %, oder zurück auf eingepasst, wenn es schon 100 % sind. */
  private toggleCenter(): void {
    if (Math.abs(this.transform.scale - 1) < 1e-6) this.fit();
    else this.zoomToScale(1);
  }

  private viewport(): Size {
    return {
      width: Math.max(1, this.stageEl.clientWidth),
      height: Math.max(1, this.stageEl.clientHeight),
    };
  }

  private apply(transform: ImageTransform): void {
    this.transform = transform;
    const { scale, x, y } = transform;
    this.imageEl.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    this.scaleButton.textContent = formatScale(scale);
    const viewport = this.viewport();
    const fit = fitScale(this.size, viewport);
    const movable =
      this.size.width * scale > viewport.width + 0.5 ||
      this.size.height * scale > viewport.height + 0.5;
    this.frame.modalEl.classList.toggle('is-zoomed', scale > fit + 1e-6);
    this.frame.modalEl.classList.toggle('is-movable', movable);
    // Einzelne Pixel scharf statt verwaschen, wenn man so nah herangeht.
    this.imageEl.classList.toggle('is-pixelated', scale >= 4);
  }

  private stagePoint(event: MouseEvent): Point {
    const rect = this.stageEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private listen(): void {
    const stage = this.stageEl;
    stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.drag = {
        start: { x: event.clientX, y: event.clientY },
        from: this.transform,
        moved: false,
        pointer: event.pointerId,
      };
      stage.setPointerCapture?.(event.pointerId);
    });
    stage.addEventListener('pointermove', (event) => {
      const drag = this.drag;
      if (!drag || drag.pointer !== event.pointerId) return;
      const dx = event.clientX - drag.start.x;
      const dy = event.clientY - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      stage.classList.add('is-panning');
      this.apply(panBy(drag.from, dx, dy, this.size, this.viewport()));
    });
    const end = (event: PointerEvent, cancelled: boolean) => {
      const drag = this.drag;
      if (!drag || drag.pointer !== event.pointerId) return;
      this.drag = null;
      stage.classList.remove('is-panning');
      // Ein Klick neben das Bild schließt, wie ein Klick auf den Hintergrund eines Dialogs.
      if (!cancelled && !drag.moved && !this.hitsImage(event)) this.close();
    };
    stage.addEventListener('pointerup', (event) => end(event, false));
    stage.addEventListener('pointercancel', (event) => end(event, true));
    stage.addEventListener('dblclick', (event) => {
      event.preventDefault();
      if (!this.hitsImage(event)) return;
      const anchor = this.stagePoint(event);
      const next = toggleZoom(this.transform, anchor, this.size, this.viewport());
      this.fitMode = next.scale <= fitScale(this.size, this.viewport()) + 1e-6;
      this.apply(next);
    });
    stage.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.zoomBy(wheelFactor(event.deltaY, event.deltaMode), this.stagePoint(event));
      },
      { passive: false },
    );
    const window = this.document.defaultView;
    if (window) {
      const onResize = () => {
        if (this.fitMode) this.fit();
        else this.apply(clampPan(this.transform, this.size, this.viewport()));
      };
      window.addEventListener('resize', onResize);
      this.cleanups.push(() => window.removeEventListener('resize', onResize));
    }
  }

  /** Liegt der Zeiger auf dem Bild? Gerechnet, weil das Element um seine linke Ecke skaliert. */
  private hitsImage(event: MouseEvent): boolean {
    const { x, y } = this.stagePoint(event);
    const { scale } = this.transform;
    return (
      x >= this.transform.x &&
      y >= this.transform.y &&
      x <= this.transform.x + this.size.width * scale &&
      y <= this.transform.y + this.size.height * scale
    );
  }

  private registerKeys(): void {
    const scope = this.frame.scope;
    const run = (action: () => void) => () => {
      action();
      return false;
    };
    for (const key of ['+', '='])
      scope.register(
        null,
        key,
        run(() => this.zoomBy(ZOOM_STEP)),
      );
    scope.register(
      null,
      '-',
      run(() => this.zoomBy(1 / ZOOM_STEP)),
    );
    scope.register(
      null,
      '0',
      run(() => this.fit()),
    );
    scope.register(
      null,
      '1',
      run(() => this.zoomToScale(1)),
    );
    scope.register(
      [],
      'ArrowLeft',
      run(() => this.go(-1)),
    );
    scope.register(
      [],
      'ArrowRight',
      run(() => this.go(1)),
    );
  }

  private button(icon: string, fallback: string, label: string, run: () => void) {
    const button = this.document.createElement('button');
    button.type = 'button';
    button.className = 'clickable-icon mycel-image-viewer-button';
    button.setAttribute('aria-label', label);
    button.dataset['tooltipPosition'] = 'top';
    const svg = this.options.icons?.createElement(this.document, icon);
    if (svg) button.append(svg);
    else button.textContent = fallback;
    button.addEventListener('click', run);
    return button;
  }

  private separator(): HTMLElement {
    const el = this.document.createElement('span');
    el.className = 'mycel-image-viewer-separator';
    el.setAttribute('aria-hidden', 'true');
    return el;
  }
}

/** Öffnet die Bildansicht; Einstieg des nachgeladenen Chunks. */
export function openImageViewer(options: ImageViewerOptions): ImageViewer {
  return new ImageViewer(options).open();
}
