// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakePdfLibraries, pdfBytes } from './testing/fake-pdfjs';
import { PdfViewer, type PdfViewerOptions } from './pdf-viewer';

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as Window & { pdfjsLib?: unknown }).pdfjsLib;
  document.head.replaceChildren();
  document.body.replaceChildren();
});

function setup(file = 'pdf:10', options: Partial<PdfViewerOptions> = {}) {
  const parts = createFakePdfLibraries(document);
  const source = { text: file };
  const errors: unknown[] = [];
  const viewer = new PdfViewer({
    parentEl: document.body,
    libraries: parts.libraries,
    read: async () => pdfBytes(source.text),
    name: () => 'Buch.pdf',
    onError: (error) => errors.push(error),
    ...options,
  });
  const find = <T extends Element = HTMLElement>(selector: string) => {
    const el = viewer.containerEl.querySelector<T>(selector);
    if (!el) throw new Error(`„${selector}“ fehlt`);
    return el;
  };
  const button = (label: string) => find<HTMLButtonElement>(`[aria-label="${label}"]`);
  const pageInput = () => find<HTMLInputElement>('.pdf-page-input');
  const key = (name: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    viewer.scrollEl.dispatchEvent(event);
    return event;
  };
  const drawnPages = () =>
    [...viewer.containerEl.querySelectorAll<HTMLElement>('.page')]
      .filter((page) => page.querySelector('canvas'))
      .map((page) => Number(page.dataset['pageNumber']));
  return { ...parts, viewer, source, errors, find, button, pageInput, key, drawnPages };
}

/** jsdom kennt kein Layout: Seiten stehen mit 12 px Abstand untereinander. */
function fakeLayout(viewer: PdfViewer, width: number, height: number) {
  let scrollTop = 0;
  Object.defineProperties(viewer.scrollEl, {
    clientWidth: { get: () => width },
    clientHeight: { get: () => height },
    scrollTop: { get: () => scrollTop, set: (value: number) => (scrollTop = Math.max(0, value)) },
  });
  const heightOf = (el: HTMLElement) => Number.parseFloat(el.style.height) || 0;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return heightOf(this);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    let top = 12;
    for (let el = this.previousElementSibling; el; el = el.previousElementSibling) {
      top += heightOf(el as HTMLElement) + 12;
    }
    return top;
  });
  return (value: number) => {
    scrollTop = value;
    viewer.scrollEl.dispatchEvent(new Event('scroll'));
  };
}

describe('PdfViewer', () => {
  it('lädt PDF.js erst beim Öffnen und zeichnet nur Seiten in der Nähe', async () => {
    const { viewer, log, find, drawnPages, button } = setup();
    expect(log.scripts).toEqual([]);
    expect(button('Nächste Seite').disabled).toBe(true);
    const loading = viewer.load();
    expect(find('.pdf-status').textContent).toBe('PDF wird geladen …');
    await loading;
    expect(log.scripts).toEqual([{ url: 'app:/vendor/pdfjs/pdf.min.mjs', module: true }]);
    expect(find('.pdf-status').hidden).toBe(true);
    expect(viewer.pageCount).toBe(10);
    expect(find('.pdf-page-count').textContent).toBe('von 10');
    await vi.waitFor(() => expect(drawnPages()).toEqual([1, 2]));
    expect(find('.page[data-page-number="1"] .textLayer span').textContent).toBe(
      'Text auf Seite 1',
    );
    expect(button('Vorherige Seite').disabled).toBe(true);
  });

  it('blättert mit Knöpfen, Seitenfeld und Tasten und gibt ferne Seiten frei', async () => {
    const { viewer, button, pageInput, key, drawnPages, log } = setup();
    await viewer.load();
    await vi.waitFor(() => expect(drawnPages()).toEqual([1, 2]));
    button('Nächste Seite').click();
    expect(viewer.page).toBe(2);
    pageInput().value = '9';
    pageInput().dispatchEvent(new Event('change'));
    expect(viewer.page).toBe(9);
    await vi.waitFor(() => expect(drawnPages()).toEqual([8, 9, 10]));
    expect(log.cleaned).toContain(1);
    pageInput().value = 'abc';
    pageInput().dispatchEvent(new Event('change'));
    expect(pageInput().value).toBe('9');
    key('Home');
    expect(viewer.page).toBe(1);
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowLeft');
    expect(viewer.page).toBe(2);
    key('End');
    expect(viewer.page).toBe(10);
    expect(button('Nächste Seite').disabled).toBe(true);
    expect(key('ArrowDown').defaultPrevented).toBe(false);
  });

  it('überschreibt eine angefangene Seitenzahl nicht, zeigt danach aber wieder die Seite', async () => {
    const { viewer, pageInput } = setup();
    await viewer.load();
    pageInput().focus();
    pageInput().value = '1';
    pageInput().dispatchEvent(new Event('input'));
    viewer.goToPage(4);
    expect(pageInput().value).toBe('1');
    pageInput().value = '99';
    pageInput().dispatchEvent(new Event('change'));
    expect(pageInput().value).toBe('10');
    // Der Fokus bleibt im Feld; Rollen und Knöpfe aktualisieren es trotzdem.
    viewer.goToPage(2);
    expect(pageInput().value).toBe('2');
  });

  it('zoomt über Knöpfe, Auswahl, Tasten und Strg+Rad', async () => {
    const { viewer, button, find, key } = setup();
    await viewer.load();
    const select = find<HTMLSelectElement>('.pdf-zoom');
    expect(select.value).toBe('page-width');
    button('Vergrößern').click();
    expect(viewer.zoom).toBe(1.1);
    expect(select.selectedOptions[0]?.textContent).toBe('110 %');
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    expect(viewer.zoom).toBe(2);
    expect(find('.page').style.width).toBe('1600px');
    expect(key('-', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(viewer.zoom).toBe(1.75);
    key('0');
    expect(viewer.zoom).toBe('page-width');
    const wheel = new WheelEvent('wheel', { ctrlKey: true, deltaY: -50, cancelable: true });
    viewer.scrollEl.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(viewer.scale).toBeGreaterThan(1);
  });

  it('lässt Strg+Rad in Einbettungen der Umgebung', async () => {
    const { viewer } = setup('pdf:2', { embedded: true });
    await viewer.load();
    const wheel = new WheelEvent('wheel', { ctrlKey: true, deltaY: -50, cancelable: true });
    viewer.scrollEl.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expect(viewer.zoom).toBe('page-width');
  });

  it('passt auf die Breite ein, folgt dem Rollen und behält die Stelle beim Zoomen', async () => {
    const { viewer } = setup('pdf:10', { page: 3 });
    const scroll = fakeLayout(viewer, 424, 600);
    await viewer.load();
    // 400 px für eine Seite, die bei 100 % 800 px breit ist.
    expect(viewer.scale).toBe(0.5);
    const pageHeight = Math.floor(((800 * 96) / 72) * 0.5);
    const topOf = (page: number) => 12 + (page - 1) * (pageHeight + 12);
    expect(viewer.scrollEl.scrollTop).toBe(topOf(3) - 12);
    scroll(topOf(6) + pageHeight / 2);
    expect(viewer.page).toBe(7);
    viewer.setZoom(1);
    // Dieselbe Stelle: Mitte der sechsten Seite, die jetzt 1066 px hoch ist.
    const doubled = Math.floor((800 * 96) / 72);
    expect(viewer.scrollEl.scrollTop).toBeCloseTo(topOf(1) + 5 * (doubled + 12) + doubled / 2, -1);
  });

  it('bleibt nach einem Sprung auf dieser Seite, auch wenn sie nicht oben steht', async () => {
    const { viewer } = setup('pdf:3');
    const scroll = fakeLayout(viewer, 424, 2000);
    await viewer.load();
    viewer.goToPage(3);
    viewer.scrollEl.dispatchEvent(new Event('scroll'));
    expect(viewer.page).toBe(3);
    scroll(0);
    expect(viewer.page).toBe(1);
  });

  it('begrenzt die gewünschte Seite auf das Dokument und behält sie beim Neuladen', async () => {
    const { viewer, source, log } = setup('pdf:4', { page: 99 });
    await viewer.load();
    expect(viewer.page).toBe(4);
    source.text = 'pdf:8';
    await viewer.load();
    expect([viewer.page, viewer.pageCount]).toEqual([4, 8]);
    expect(log.destroyed).toBe(1);
  });

  it('fragt nach dem Passwort', async () => {
    const { viewer, find } = setup('geheim:sesam:2');
    const loading = viewer.load();
    const submit = async (password: string) => {
      find<HTMLInputElement>('.pdf-password input').value = password;
      find<HTMLFormElement>('.pdf-password').requestSubmit();
    };
    await vi.waitFor(() => find('.pdf-password'));
    await submit('falsch');
    expect(find('.pdf-password label').textContent).toContain('stimmt nicht');
    await submit('sesam');
    await loading;
    expect(viewer.pageCount).toBe(2);
    expect(find('.pdf-status').hidden).toBe(true);
  });

  it('erklärt Fehler und versucht es auf Knopfdruck erneut', async () => {
    const { viewer, source, find, errors } = setup('Unsinn');
    await viewer.load();
    expect(find('.pdf-status').textContent).toContain(
      '„Buch.pdf“ ließ sich nicht anzeigen. Sie ist kein lesbares PDF',
    );
    expect(errors).toHaveLength(1);
    source.text = 'pdf:1';
    find<HTMLButtonElement>('.pdf-status button').click();
    await vi.waitFor(() => expect(viewer.pageCount).toBe(1));
  });

  it('kopiert den Link auf die aktuelle Seite', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { viewer, button } = setup('pdf:5', {
      page: 2,
      pageLink: (page) => `[[Buch.pdf#page=${page}]]`,
    });
    await viewer.load();
    button('Link zur Seite kopieren').click();
    await vi.waitFor(() => expect(document.querySelector('.notice')).not.toBeNull());
    expect(writeText).toHaveBeenCalledWith('[[Buch.pdf#page=2]]');
  });

  it('gibt beim Schließen alles frei, auch mitten im Laden', async () => {
    const { viewer, log } = setup();
    const loading = viewer.load();
    await vi.waitFor(() => expect(log.sources).toHaveLength(1));
    viewer.destroy();
    await loading;
    expect(log.destroyed).toBe(1);
    expect(document.body.querySelector('.pdf-container')).toBeNull();
  });
});
