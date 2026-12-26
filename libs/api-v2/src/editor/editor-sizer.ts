import type { EditorView } from '@codemirror/view';

/**
 * Legt zwei Hüllen um den Text des Editors, `.cm-sizer` und darin `.cm-contentContainer`, wie sie
 * Plugins von Obsidian kennen. TaskNotes hängt in `.cm-sizer` seine Aufgabenkarte über und die
 * Beziehungen unter den Text, Copilot misst daran die Breite der Textspalte.
 *
 * CodeMirror setzt die Leisten am Rand mit dem Text als Bezugspunkt in seinen Scroller. Der Text
 * steckt nun eine Ebene tiefer; beide Aufrufe landen deshalb neben ihm.
 */
export function wrapEditorContent({ scrollDOM, contentDOM }: EditorView): void {
  const document = scrollDOM.ownerDocument;
  const sizerEl = document.createElement('div');
  sizerEl.className = 'cm-sizer';
  const containerEl = document.createElement('div');
  containerEl.className = 'cm-contentContainer';
  sizerEl.append(containerEl);
  scrollDOM.insertBefore(sizerEl, contentDOM);
  containerEl.append(contentDOM);

  const insertBefore = scrollDOM.insertBefore.bind(scrollDOM);
  scrollDOM.insertBefore = <T extends Node>(node: T, before: Node | null): T =>
    before?.parentNode === containerEl
      ? containerEl.insertBefore(node, before)
      : insertBefore(node, before);

  const appendChild = scrollDOM.appendChild.bind(scrollDOM);
  scrollDOM.appendChild = <T extends Node>(node: T): T =>
    (node as Partial<Element>).classList?.contains('cm-gutters')
      ? containerEl.appendChild(node)
      : appendChild(node);
}
