// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { livePreview, mycelMarkdownLanguage, mycelSyntaxHighlighting } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { linkClicks } from './link-clicks';

const TEXT = 'Anfang\n\nSiehe [[Ziel#Teil|dort]] und ![[Bild.png]].';

const views: EditorView[] = [];

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror fragt beim Drücken der Maustaste nach den Rechtecken.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

function setup({ enabled = true, cursor = 0 } = {}) {
  const openLink = vi.fn();
  const renderer = { linkOpener: () => undefined, openLink } as unknown as MarkdownRenderService;
  const state = EditorState.create({
    doc: TEXT,
    selection: { anchor: cursor },
    extensions: [
      mycelMarkdownLanguage(),
      mycelSyntaxHighlighting(),
      livePreview(),
      linkClicks({ renderer, sourcePath: () => 'Quelle.md', enabled: () => enabled }),
    ],
  });
  ensureSyntaxTree(state, state.doc.length);
  const view = new EditorView({ state, parent: document.body });
  views.push(view);
  const element = (text: string) => {
    const found = [...view.dom.querySelectorAll('.cm-hmd-internal-link')].filter((el) =>
      el.textContent?.includes(text),
    );
    return found.at(-1)!;
  };
  /** Drückt und löst die Maustaste; liefert, ob der Editor das Drücken noch zu sehen bekam. */
  const click = (target: Element, init: MouseEventInit = {}) => {
    const seen = vi.fn();
    view.contentDOM.addEventListener('mousedown', seen, { once: true });
    const options = { bubbles: true, cancelable: true, ...init };
    target.dispatchEvent(new MouseEvent('mousedown', options));
    target.dispatchEvent(new MouseEvent(init.button === 1 ? 'auxclick' : 'click', options));
    return seen.mock.calls.length > 0;
  };
  return { view, openLink, element, click };
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

describe('linkClicks', () => {
  it('öffnet einen Link, ohne den Cursor hineinzusetzen', () => {
    const { view, openLink, element, click } = setup();
    expect(click(element('dort'))).toBe(false);
    expect(openLink).toHaveBeenCalledExactlyOnceWith('Ziel#Teil', 'Quelle.md', false);
    expect(view.state.selection.main.head).toBe(0);
  });

  it('nimmt Strg und Mittelklick als neuen Tab', () => {
    const { openLink, element, click } = setup();
    click(element('dort'), { ctrlKey: true });
    click(element('dort'), { button: 1 });
    expect(openLink.mock.calls.map((call) => call[2])).toEqual(['tab', 'tab']);
  });

  it('lässt den Link in Ruhe, an dem gerade geschrieben wird', () => {
    const { view, openLink, element, click } = setup({ cursor: TEXT.indexOf('dort') });
    // Ohne Fokus schreibt niemand; der Cursor steht dort nur noch von vorhin.
    click(element('dort'));
    expect(openLink).toHaveBeenCalledTimes(1);

    view.focus();
    expect(click(element('dort'))).toBe(true);
    expect(openLink).toHaveBeenCalledTimes(1);
    click(element('dort'), { ctrlKey: true });
    expect(openLink).toHaveBeenCalledTimes(2);
  });

  it('überlässt Umschalt, die rechte Taste, Text und Einbettungen dem Editor', () => {
    const { view, openLink, element, click } = setup();
    expect(click(element('dort'), { shiftKey: true })).toBe(true);
    expect(click(element('dort'), { button: 2 })).toBe(true);
    expect(click(view.contentDOM.querySelector('.cm-line')!)).toBe(true);
    const embed = view.dom.querySelector('.cm-hmd-embed');
    expect(embed).not.toBeNull();
    expect(click(embed!)).toBe(true);
    expect(openLink).not.toHaveBeenCalled();
  });

  it('öffnet Links in Tabellen, ohne die Zelle zu bearbeiten', () => {
    const { view, openLink, click } = setup();
    const table = document.createElement('div');
    table.className = 'cm-table-widget';
    table.innerHTML = '<a class="internal-link" data-href="Skript.pdf">Skript</a>';
    const cell = vi.fn();
    table.addEventListener('click', cell);
    view.dom.append(table);
    click(table.querySelector('a')!);
    expect(openLink).toHaveBeenCalledExactlyOnceWith('Skript.pdf', 'Quelle.md', false);
    expect(cell).not.toHaveBeenCalled();
  });

  it('ist klassisch aus', () => {
    const { openLink, element, click } = setup({ enabled: false });
    expect(click(element('dort'))).toBe(true);
    expect(click(element('dort'), { ctrlKey: true })).toBe(true);
    expect(openLink).not.toHaveBeenCalled();
  });

  it('öffnet klassisch in Tabellen nur mit Zusatztaste, sonst wird die Zelle bearbeitet', () => {
    const { view, openLink, click } = setup({ enabled: false });
    const table = document.createElement('div');
    table.className = 'cm-table-widget';
    table.innerHTML = '<a class="internal-link" data-href="Skript.pdf">Skript</a>';
    const cell = vi.fn();
    table.addEventListener('click', cell);
    view.dom.append(table);
    click(table.querySelector('a')!);
    expect(openLink).not.toHaveBeenCalled();
    expect(cell).toHaveBeenCalledOnce();
    click(table.querySelector('a')!, { ctrlKey: true });
    expect(openLink).toHaveBeenCalledExactlyOnceWith('Skript.pdf', 'Quelle.md', 'tab');
    expect(cell).toHaveBeenCalledOnce();
  });
});
