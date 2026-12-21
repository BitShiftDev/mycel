// @vitest-environment jsdom
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { livePreviewState } from './editor-fields';

describe('livePreviewState', () => {
  let view: EditorView | null = null;
  afterEach(() => {
    view?.destroy();
    view = null;
    document.body.replaceChildren();
  });

  it('knows whether the left mouse button is held in the editor', async () => {
    view = new EditorView({
      state: EditorState.create({ doc: 'Text', extensions: [livePreviewState] }),
      parent: document.body,
    });
    expect(view.plugin(livePreviewState)?.mousedown).toBe(false);

    view.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
    expect(view.plugin(livePreviewState)?.mousedown).toBe(false);
    view.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.plugin(livePreviewState)?.mousedown).toBe(true);

    // Losgelassen außerhalb des Editors zählt auch; danach zeichnet der Editor neu.
    const dispatched = vi.spyOn(view, 'dispatch');
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    expect(view.plugin(livePreviewState)?.mousedown).toBe(false);
    await Promise.resolve();
    expect(dispatched).toHaveBeenCalledWith({});
  });
});
