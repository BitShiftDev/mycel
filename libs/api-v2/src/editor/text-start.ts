import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/**
 * Wo der Text beginnt, wenn der Cursor noch ganz am Anfang vor den Eigenschaften steht, wie nach dem
 * Öffnen einer Notiz; sonst `null`. Was dort eingefügt würde, zerstörte die Eigenschaften.
 */
export function textStart(state: EditorState): number | null {
  const { from, to } = state.selection.main;
  const first = syntaxTree(state).topNode.firstChild;
  if (from !== 0 || to !== 0 || first?.name !== 'Frontmatter') return null;
  return first.to < state.doc.length ? first.to + 1 : null;
}

/** Bringt den Cursor vor dem Einfügen aus den Eigenschaften an den Anfang des Texts. */
export function enterText(view: EditorView): void {
  const start = textStart(view.state);
  if (start !== null) view.dispatch({ selection: { anchor: start } });
}
