// @vitest-environment jsdom
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mycelMarkdownLanguage } from './markdown-language';
import {
  buildBlockPreviews,
  buildCodeTokens,
  richPreview,
  type RichRenderer,
} from './rich-preview';

function renderer(overrides: Partial<RichRenderer> = {}): RichRenderer {
  const element = (document: Document, text: string) => {
    const el = document.createElement('span');
    el.className = 'fake';
    el.textContent = text;
    return el;
  };
  return {
    math: (source, _display, document) => element(document, `math:${source}`),
    diagram: (source, document) => element(document, `diagram:${source}`),
    tokenize: (code) => [{ from: 0, to: Math.min(3, code.length), className: 'cm-keyword' }],
    generation: () => 0,
    ...overrides,
  };
}

function stateOf(doc: string, anchor = 0): EditorState {
  return EditorState.create({ doc, selection: { anchor }, extensions: [mycelMarkdownLanguage()] });
}

function ranges(set: ReturnType<typeof buildBlockPreviews>) {
  const result: { from: number; to: number; block: boolean; className: unknown }[] = [];
  for (const cursor = set.iter(); cursor.value; cursor.next()) {
    const spec = cursor.value.spec as { block?: boolean; class?: string };
    result.push({
      from: cursor.from,
      to: cursor.to,
      block: spec.block === true,
      className: spec.class,
    });
  }
  return result;
}

afterEach(() => document.body.replaceChildren());

describe('Blöcke der Live Preview', () => {
  const doc = 'a\n\n$$\nx\n$$\n\n```mermaid\ngraph TD\n```\n';

  it('ersetzt Formeln und Diagramme, solange der Cursor außerhalb steht', () => {
    expect(ranges(buildBlockPreviews(stateOf(doc), renderer()))).toEqual([
      { from: 3, to: 10, block: true, className: undefined },
      { from: 12, to: 35, block: true, className: undefined },
    ]);
  });

  it('zeigt beim Bearbeiten den Quelltext und die Vorschau darunter', () => {
    const first = ranges(buildBlockPreviews(stateOf(doc, 6), renderer()))[0];
    expect(first).toMatchObject({ from: 10, to: 10, block: true });
  });

  it('lässt Blöcke in Zitaten als Quelltext', () => {
    expect(ranges(buildBlockPreviews(stateOf('a\n\n> $$\n> x\n> $$'), renderer()))).toEqual([]);
  });

  it('färbt den Inhalt eines Codeblocks an der richtigen Stelle', () => {
    const state = stateOf('a\n\n```js\nlet x\n```');
    const set = buildCodeTokens(state, renderer(), [{ from: 0, to: state.doc.length }], () => {});
    expect(ranges(set)).toEqual([{ from: 9, to: 12, block: false, className: 'cm-keyword' }]);
  });

  it('zeichnet im Editor und holt Farben nach, sobald sie geladen sind', async () => {
    let loaded = false;
    const tokenize = vi.fn<RichRenderer['tokenize']>((_code, _language, ready) => {
      if (loaded) return [{ from: 0, to: 3, className: 'cm-keyword' }];
      loaded = true;
      queueMicrotask(ready);
      return null;
    });
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: 'a $b$\n\n$$\nx\n$$\n\n```js\nlet x\n```',
        extensions: [mycelMarkdownLanguage(), richPreview(renderer({ tokenize }))],
      }),
    });
    forceParsing(view, view.state.doc.length, 1000);
    await Promise.resolve();
    expect([...view.dom.querySelectorAll('.fake')].map((el) => el.textContent)).toEqual([
      'math:b',
      'math:x',
    ]);
    expect(view.dom.querySelector('.cm-keyword')?.textContent).toBe('let');
    view.destroy();
  });
});
