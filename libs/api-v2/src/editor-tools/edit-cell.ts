import { EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { mycelMarkdownLanguage } from '@mycel/markdown';
import { cellFieldOf } from '../editor/cell-field';

/** Meldet eine Änderung am Feld wie eine Eingabe; der Tabellen-Editor schreibt sie in den Text. */
function announce(input: HTMLTextAreaElement, inputType: string): void {
  const view = input.ownerDocument.defaultView;
  if (view) input.dispatchEvent(new view.InputEvent('input', { bubbles: true, inputType }));
}

/** Das Feld der Tabellenzelle, in der man gerade schreibt; `null` außerhalb und ohne Schreibrecht. */
export function focusedCell(view: EditorView): HTMLTextAreaElement | null {
  const input = cellFieldOf(view)?.input;
  return input && !input.readOnly ? input : null;
}

/** Setzt Text an den Cursor einer Zelle, anstelle dessen, was dort markiert ist. */
export function insertInCell(input: HTMLTextAreaElement, text: string): void {
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
  announce(input, 'insertFromPaste');
}

/** Der Text einer Zelle samt Auswahl als eigener kleiner Editor-Zustand. */
export function cellState(input: HTMLTextAreaElement): EditorState {
  const isBackward = input.selectionDirection === 'backward';
  const { selectionStart: start, selectionEnd: end } = input;
  return EditorState.create({
    doc: input.value,
    selection: { anchor: isBackward ? end : start, head: isBackward ? start : end },
    extensions: mycelMarkdownLanguage(),
  });
}

/**
 * Wendet eine Änderung, die für den Editor geschrieben ist, auf den Text einer Zelle an, etwa
 * {@link formatChange}.
 */
export function editCell(
  input: HTMLTextAreaElement,
  change: (state: EditorState) => TransactionSpec,
): void {
  const state = cellState(input);
  const spec = change(state);
  const { newDoc, newSelection } = state.update(spec);
  input.value = newDoc.toString();
  input.setSelectionRange(newSelection.main.from, newSelection.main.to);
  announce(input, spec.userEvent === 'input.format' ? 'formatText' : 'insertText');
}
