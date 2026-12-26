// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App } from './app';
import { fileUrl, openFileUrls } from './file-url';

const SVG = 'http://www.w3.org/2000/svg';

function setup() {
  const openLinkText = vi.fn(async () => undefined);
  const app = { vault: { getName: () => 'Mein Vault' }, workspace: { openLinkText } };
  const handler = openFileUrls(app as unknown as App, document);
  /** Klickt auf ein Element in einem Link, wie ihn der SVG-Export von Excalidraw schreibt. */
  const click = (url: string, attribute = 'href', init: MouseEventInit = {}) => {
    const link = document.body.appendChild(document.createElementNS(SVG, 'a'));
    link.setAttribute(attribute, url);
    const shape = link.appendChild(document.createElementNS(SVG, 'path'));
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    shape.dispatchEvent(event);
    return event;
  };
  return { openLinkText, handler, click };
}

afterEach(() => document.body.replaceChildren());

describe('Adressen von Dateien', () => {
  it('öffnen bei einem Klick die Datei, mit Strg in einem neuen Tab', () => {
    const { openLinkText, handler, click } = setup();
    const url = fileUrl('Mein Vault', 'Ordner/Zwei Wörter & mehr.md');
    expect(click(url).defaultPrevented).toBe(true);
    expect(openLinkText).toHaveBeenLastCalledWith('Ordner/Zwei Wörter & mehr.md', '', false);
    click(url, 'xlink:href', { ctrlKey: true });
    expect(openLinkText).toHaveBeenLastCalledWith('Ordner/Zwei Wörter & mehr.md', '', 'tab');
    handler.dispose();
    click(url);
    expect(openLinkText).toHaveBeenCalledTimes(2);
  });

  it('lassen andere Links und andere Vaults in Ruhe', () => {
    const { openLinkText, handler, click } = setup();
    expect(click('https://example.org').defaultPrevented).toBe(false);
    expect(click(fileUrl('Anderer Vault', 'Notiz.md')).defaultPrevented).toBe(false);
    expect(openLinkText).not.toHaveBeenCalled();
    handler.dispose();
  });
});
