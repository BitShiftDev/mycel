// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Keymap } from '../keymap/keymap';
import { ImageZoom, galleryOf, zoomableImage } from './image-zoom';

/** jsdom lädt keine Bilder; die Maße stehen hier fest. */
function image(
  parent: Element,
  width = 800,
  height = 600,
  src = 'mycel-file://v/Bild.png',
): HTMLImageElement {
  const img = document.createElement('img');
  img.src = src;
  Object.defineProperty(img, 'naturalWidth', { value: width });
  Object.defineProperty(img, 'naturalHeight', { value: height });
  parent.append(img);
  return img;
}

function rendered(className = 'markdown-preview-view markdown-rendered'): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  document.body.append(el);
  return el;
}

function doubleClick(target: Element): MouseEvent {
  const event = new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('zoomableImage', () => {
  it('nimmt geladene Bilder in gerendertem Markdown', () => {
    const img = image(rendered());
    expect(zoomableImage(img)).toBe(img);
  });

  it('übergeht Bilder außerhalb, in Links, im Canvas und ungeladene', () => {
    expect(zoomableImage(image(document.body))).toBeNull();
    const root = rendered();
    const link = document.createElement('a');
    root.append(link);
    expect(zoomableImage(image(link))).toBeNull();
    const canvas = rendered('canvas');
    const card = document.createElement('div');
    card.className = 'markdown-rendered';
    canvas.append(card);
    expect(zoomableImage(image(card))).toBeNull();
    expect(zoomableImage(image(root, 0, 0))).toBeNull();
    expect(zoomableImage(root)).toBeNull();
  });
});

describe('galleryOf', () => {
  it('sammelt die Bilder der ganzen Ansicht, auch über Blöcke der Live Preview', () => {
    const view = rendered('markdown-source-view');
    const blocks = [0, 1].map(() => {
      const block = document.createElement('div');
      block.className = 'cm-embed-block markdown-rendered';
      view.append(block);
      return block;
    });
    const first = image(blocks[0]!);
    const second = image(blocks[1]!);
    image(blocks[1]!, 0, 0);
    expect(galleryOf(second)).toEqual([first, second]);
  });
});

describe('ImageZoom', () => {
  it('öffnet beim Doppelklick die Ansicht und schließt sie mit Escape', async () => {
    const keymap = new Keymap({ isMac: false });
    const zoom = new ImageZoom({ keymap });
    const stopKeys = keymap.attach(document);
    const stop = zoom.attach(document);
    const img = image(rendered());

    const event = doubleClick(img);
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(document.querySelector('.mycel-image-viewer')).not.toBeNull());
    expect(zoom.isOpen).toBe(true);
    const shown = document.querySelector<HTMLImageElement>('.mycel-image-viewer-image')!;
    expect(shown.src).toBe(img.src);

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(document.querySelector('.mycel-image-viewer')).toBeNull();
    expect(zoom.isOpen).toBe(false);
    stop.dispose();
    stopKeys.dispose();
  });

  it('lässt Plugins mit eigenem Doppelklick den Vortritt', async () => {
    const zoom = new ImageZoom({ keymap: new Keymap({ isMac: false }) });
    const stop = zoom.attach(document);
    const img = image(rendered());
    img.addEventListener('dblclick', (event) => event.preventDefault());
    doubleClick(img);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.mycel-image-viewer')).toBeNull();
    stop.dispose();
  });

  it('schließt die Ansicht, wenn das Dokument abgemeldet wird', async () => {
    const zoom = new ImageZoom({ keymap: new Keymap({ isMac: false }) });
    const stop = zoom.attach(document);
    doubleClick(image(rendered()));
    await vi.waitFor(() => expect(zoom.isOpen).toBe(true));
    stop.dispose();
    expect(document.querySelector('.mycel-image-viewer')).toBeNull();
  });
});
