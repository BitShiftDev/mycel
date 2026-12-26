// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { livePreview } from './live-preview';
import { mycelMarkdownLanguage } from './markdown-language';

function open(doc: string): EditorView {
  const state = EditorState.create({ doc, extensions: [mycelMarkdownLanguage(), livePreview()] });
  ensureSyntaxTree(state, doc.length, 5000);
  return new EditorView({ parent: document.body, state });
}

function click(view: EditorView): void {
  const checkbox = view.dom.querySelector<HTMLElement>('.task-list-item-checkbox')!;
  checkbox.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  checkbox.click();
}

afterEach(() => document.body.replaceChildren());

describe('Checkbox einer Aufgabe in der Live Preview', () => {
  it('schaltet die Aufgabe im Text um', () => {
    const view = open('Text\n\n- [ ] Aufgabe');
    click(view);
    expect(view.state.doc.toString()).toBe('Text\n\n- [x] Aufgabe');
    expect(view.dom.querySelector<HTMLInputElement>('input')!.checked).toBe(true);
    click(view);
    expect(view.state.doc.toString()).toBe('Text\n\n- [ ] Aufgabe');
    view.destroy();
  });

  it('überlässt den Klick einem Plugin, das ihn selbst behandelt', () => {
    const view = open('Text\n\n- [ ] Aufgabe');
    // Wie Tasks: ein Handler am Rahmen des Editors, der die ganze Zeile ersetzt.
    view.dom.addEventListener('click', (event) => {
      event.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(event.target as HTMLElement));
      view.dispatch({ changes: { from: line.from, to: line.to, insert: '- [x] Aufgabe ✅' } });
    });
    click(view);
    expect(view.state.doc.toString()).toBe('Text\n\n- [x] Aufgabe ✅');
    view.destroy();
  });
});
