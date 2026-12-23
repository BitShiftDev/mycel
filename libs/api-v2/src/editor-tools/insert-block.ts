import type { EditorState, TransactionSpec } from '@codemirror/state';
import { ownBlock } from '../editor/own-block';

function insertion(
  from: number,
  to: number,
  insert: string,
  cursor: number,
): TransactionSpec & { readonly userEvent: string } {
  return {
    changes: { from, to, insert },
    selection: { anchor: from + cursor },
    userEvent: 'input.format',
    scrollIntoView: true,
  };
}

/** Setzt eine Trennlinie unter die Zeile mit dem Cursor; weiter geht es in der Zeile danach. */
export function ruleChange(state: EditorState): TransactionSpec {
  const { from, insert } = ownBlock(state.doc, state.selection.main.head, '---');
  // Ganz am Anfang der Notiz begänne `---` die Eigenschaften.
  const text = from === 0 ? `\n${insert}` : insert;
  return insertion(from, from, text, text.indexOf('---') + 4);
}

/** Setzt eine abgesetzte Formel `$$…$$` unter die Zeile mit dem Cursor oder um die Auswahl. */
export function mathBlockChange(state: EditorState): TransactionSpec {
  const { doc, selection } = state;
  const { from, to, head, empty } = selection.main;
  if (empty) {
    const block = ownBlock(doc, head, '$$\n\n$$');
    return insertion(block.from, block.from, block.insert, block.insert.indexOf('$$') + 3);
  }
  const formula = doc.sliceString(from, to).trim();
  const isLineStart = doc.sliceString(doc.lineAt(from).from, from).trim() === '';
  const isLineEnd = doc.sliceString(to, doc.lineAt(to).to).trim() === '';
  const lead = `${isLineStart ? '' : '\n\n'}$$\n${formula}`;
  return insertion(from, to, `${lead}\n$$${isLineEnd ? '' : '\n\n'}`, lead.length);
}
