import { deviceKind } from '@mycel/core';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { MarkdownView } from './markdown-view';

/**
 * Setzt den Fokus in die Notiz eines Tabs, etwa nach dem Öffnen oder Anlegen: beim Bearbeiten den
 * Cursor in den Text, damit man gleich losschreiben kann, sonst in die Leseansicht, damit die
 * Pfeiltasten scrollen. Andere Views lässt es in Ruhe.
 *
 * Auf Handy und Tablet ginge damit die Bildschirmtastatur auf und verdeckte die halbe Notiz. Dort
 * bekommt nur eine leere Notiz den Cursor, und die auch dann, wenn der Tab zuletzt zum Lesen da war.
 */
export function focusEditor(leaf: WorkspaceLeaf | null): void {
  if (!(leaf?.view instanceof MarkdownView)) return;
  const { view } = leaf;
  if (deviceKind() !== 'desktop') {
    if (view.editorView.state.doc.length > 0) return;
    void view.setMode('source');
  }
  view.focus();
}
