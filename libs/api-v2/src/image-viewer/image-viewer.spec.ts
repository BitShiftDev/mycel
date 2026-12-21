// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Keymap } from '../keymap/keymap';
import { FIT_MARGIN } from './image-view-model';
import { ImageViewer, imageName, openImageViewer } from './image-viewer';

const WIDTH = 1000;
const HEIGHT = 800;

/** jsdom misst nichts; die Bühne der Ansicht bekommt eine feste Größe. */
beforeAll(() => {
  for (const [name, value] of [
    ['clientWidth', WIDTH],
    ['clientHeight', HEIGHT],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('mycel-image-viewer-stage') ? value : 0;
      },
    });
  }
});

afterAll(() => {
  // Zurück zu den Gettern von jsdom auf `Element.prototype`.
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
});

afterEach(() => document.body.replaceChildren());

function source(width: number, height: number, src: string, alt = ''): HTMLImageElement {
  const img = document.createElement('img');
  img.src = src;
  if (alt) img.alt = alt;
  Object.defineProperty(img, 'naturalWidth', { value: width });
  Object.defineProperty(img, 'naturalHeight', { value: height });
  return img;
}

function open(images: HTMLImageElement[], index = 0) {
  const keymap = new Keymap({ isMac: false });
  const stopKeys = keymap.attach(document);
  let closed = 0;
  const viewer = openImageViewer({
    document,
    keymap,
    images,
    index,
    onClose: () => closed++,
  });
  return { viewer, stopKeys, closed: () => closed };
}

function key(key: string): void {
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
}

function pointer(type: string, target: Element, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  target.dispatchEvent(event);
}

const big = () => source(4000, 2000, 'mycel-file://v/Ordner/Gro%C3%9Fes%20Bild.png?123');

describe('ImageViewer', () => {
  it('öffnet eingepasst und mittig, mit Name und Maßstab', () => {
    const { viewer } = open([big()]);
    const scale = (WIDTH - 2 * FIT_MARGIN) / 4000;
    expect(viewer.currentTransform.scale).toBeCloseTo(scale);
    expect(viewer.currentTransform.x).toBeCloseTo(FIT_MARGIN);
    expect(viewer.imageEl.style.width).toBe('4000px');
    expect(viewer.toolbarEl.textContent).toContain('Großes Bild.png');
    expect(viewer.toolbarEl.textContent).toContain(`${Math.round(scale * 100)} %`);
    expect(viewer.frame.modalEl.getAttribute('aria-label')).toBe('Bildansicht: Großes Bild.png');
    expect(document.activeElement).toBe(viewer.frame.modalEl);
    viewer.close();
  });

  it('zoomt mit Tasten und kehrt mit 0 zurück', () => {
    const { viewer, stopKeys } = open([big()]);
    const fit = viewer.currentTransform.scale;
    key('+');
    expect(viewer.currentTransform.scale).toBeGreaterThan(fit);
    expect(viewer.frame.modalEl.classList).toContain('is-zoomed');
    key('1');
    expect(viewer.currentTransform.scale).toBe(1);
    key('-');
    expect(viewer.currentTransform.scale).toBeLessThan(1);
    key('0');
    expect(viewer.currentTransform.scale).toBeCloseTo(fit);
    expect(viewer.frame.modalEl.classList).not.toContain('is-zoomed');
    viewer.close();
    stopKeys.dispose();
  });

  it('zoomt mit dem Mausrad um den Zeiger', () => {
    const { viewer } = open([big()]);
    const before = viewer.currentTransform;
    const anchor = { x: 300, y: 400 };
    const point = (anchor.x - before.x) / before.scale;
    viewer.stageEl.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -100,
        clientX: anchor.x,
        clientY: anchor.y,
        cancelable: true,
      }),
    );
    const after = viewer.currentTransform;
    expect(after.scale).toBeGreaterThan(before.scale);
    expect((anchor.x - after.x) / after.scale).toBeCloseTo(point);
    viewer.close();
  });

  it('wechselt per Doppelklick ins Bild zwischen eingepasst und 100 %', () => {
    const { viewer } = open([big()]);
    const fit = viewer.currentTransform.scale;
    const dblclick = () =>
      viewer.stageEl.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 500, clientY: 400 }),
      );
    dblclick();
    expect(viewer.currentTransform.scale).toBe(1);
    dblclick();
    expect(viewer.currentTransform.scale).toBeCloseTo(fit);
    viewer.close();
  });

  it('verschiebt beim Ziehen und schließt nicht danach', () => {
    const { viewer, closed } = open([big()]);
    viewer.zoomToScale(1);
    const before = viewer.currentTransform.x;
    pointer('pointerdown', viewer.stageEl, 500, 400);
    pointer('pointermove', viewer.stageEl, 400, 400);
    pointer('pointerup', viewer.stageEl, 400, 400);
    expect(viewer.currentTransform.x).toBe(before - 100);
    expect(viewer.isOpen).toBe(true);
    expect(closed()).toBe(0);
    viewer.close();
  });

  it('schließt bei einem Klick neben das Bild, nicht bei einem Klick darauf', () => {
    const { viewer, closed } = open([source(200, 100, 'mycel-file://v/klein.png')]);
    // Das Bild steht mittig: 400–600 × 350–450.
    pointer('pointerdown', viewer.stageEl, 500, 400);
    pointer('pointerup', viewer.stageEl, 500, 400);
    expect(viewer.isOpen).toBe(true);
    pointer('pointerdown', viewer.stageEl, 50, 50);
    pointer('pointerup', viewer.stageEl, 50, 50);
    expect(viewer.isOpen).toBe(false);
    expect(closed()).toBe(1);
    expect(document.querySelector('.mycel-image-viewer')).toBeNull();
  });

  it('blättert mit Pfeilen und Knöpfen durch die Bilder der Notiz', () => {
    const images = [
      source(800, 600, 'mycel-file://v/a.png', 'Erstes'),
      source(800, 600, 'mycel-file://v/b.png'),
      source(800, 600, 'mycel-file://v/c.png'),
    ];
    const { viewer, stopKeys } = open(images, 1);
    expect(viewer.toolbarEl.textContent).toContain('2 von 3');
    key('ArrowLeft');
    expect(viewer.currentIndex).toBe(0);
    expect(viewer.imageEl.src).toBe(images[0]!.src);
    expect(viewer.toolbarEl.textContent).toContain('Erstes');
    key('ArrowLeft');
    expect(viewer.currentIndex).toBe(2);
    viewer.toolbarEl.querySelector<HTMLButtonElement>('[aria-label^="Nächstes"]')!.click();
    expect(viewer.currentIndex).toBe(0);
    viewer.close();
    stopKeys.dispose();
  });

  it('zeigt für ein einzelnes Bild keine Knöpfe zum Blättern', () => {
    const { viewer } = open([big()]);
    expect(viewer.toolbarEl.querySelector('[aria-label^="Nächstes"]')).toBeNull();
    viewer.toolbarEl.querySelector<HTMLButtonElement>('[aria-label^="Schließen"]')!.click();
    expect(viewer.isOpen).toBe(false);
  });

  it('gibt den Fokus beim Schließen zurück', () => {
    const before = document.createElement('button');
    document.body.append(before);
    before.focus();
    const viewer = new ImageViewer({
      document,
      keymap: new Keymap({ isMac: false }),
      images: [big()],
      index: 0,
    }).open();
    expect(document.activeElement).not.toBe(before);
    viewer.close();
    expect(document.activeElement).toBe(before);
  });
});

describe('imageName', () => {
  it('nimmt den Alt-Text, sonst den Dateinamen', () => {
    expect(imageName(source(1, 1, 'https://example.org/a/b%20c.jpg?x=1', 'Skizze'))).toBe('Skizze');
    expect(imageName(source(1, 1, 'https://example.org/a/b%20c.jpg?x=1'))).toBe('b c.jpg');
    expect(imageName(source(1, 1, 'https://example.org/'))).toBe('Bild');
  });
});
