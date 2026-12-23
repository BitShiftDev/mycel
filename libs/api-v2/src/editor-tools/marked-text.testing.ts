import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import { mycelMarkdownLanguage } from '@mycel/markdown';

/** `|` ist der Cursor, `‹…›` die Auswahl; mit ihr bleibt `|` Text, etwa in einer Tabelle. */
export function stateOf(marked: string): EditorState {
  const from = marked.search(marked.includes('‹') ? /‹/ : /\|/);
  const to = marked.includes('›') ? marked.indexOf('›') - 1 : from;
  return EditorState.create({
    doc: marked.replace(marked.includes('‹') ? /[‹›]/g : '|', ''),
    selection: EditorSelection.single(from, to),
    extensions: [mycelMarkdownLanguage()],
  });
}

/** Wendet eine Änderung an; das Ergebnis kommt in derselben Schreibweise wie bei {@link stateOf}. */
export function run(marked: string, change: (state: EditorState) => TransactionSpec): string {
  const before = stateOf(marked);
  const { state } = before.update(change(before));
  const text = state.doc.toString();
  const { main } = state.selection;
  return main.empty
    ? `${text.slice(0, main.from)}|${text.slice(main.from)}`
    : `${text.slice(0, main.from)}‹${text.slice(main.from, main.to)}›${text.slice(main.to)}`;
}
