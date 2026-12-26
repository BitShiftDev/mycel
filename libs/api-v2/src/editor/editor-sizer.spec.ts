// @vitest-environment jsdom
import { StateEffect } from '@codemirror/state';
import { EditorView, gutter, GutterMarker, lineNumbers } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { wrapEditorContent } from './editor-sizer';

class Mark extends GutterMarker {}

let view: EditorView | undefined;

afterEach(() => view?.destroy());

function classesIn(selector: string): string[] {
  return [...view!.dom.querySelector(selector)!.children].map((el) => el.classList[0]!);
}

describe('wrapEditorContent', () => {
  it('legt den Text in .cm-sizer und .cm-contentContainer', () => {
    view = new EditorView({ parent: document.body });
    wrapEditorContent(view);

    expect(classesIn('.cm-scroller')).toContain('cm-sizer');
    expect(classesIn('.cm-sizer')).toEqual(['cm-contentContainer']);
    expect(view.contentDOM.parentElement?.className).toBe('cm-contentContainer');

    view.dispatch({ changes: { from: 0, insert: 'Hallo' } });
    expect(view.contentDOM.textContent).toBe('Hallo');
  });

  it('stellt Leisten auf beiden Seiten neben den Text, auch beim Neuzeichnen', () => {
    view = new EditorView({ parent: document.body });
    wrapEditorContent(view);
    view.dispatch({
      effects: StateEffect.appendConfig.of([
        lineNumbers(),
        gutter({ side: 'after', lineMarker: () => new Mark() }),
      ]),
    });
    expect(classesIn('.cm-contentContainer')).toEqual(['cm-gutters', 'cm-content', 'cm-gutters']);

    view.dispatch({ changes: { from: 0, insert: 'a\n'.repeat(500) } });
    expect(classesIn('.cm-contentContainer')).toEqual(['cm-gutters', 'cm-content', 'cm-gutters']);
  });
});
