import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { MarkdownView } from './markdown-view';

/**
 * Setzt den Cursor in die Notiz eines Tabs, etwa nach dem Anlegen, damit man gleich losschreiben
 * kann. In der Leseansicht und in anderen Views bleibt der Fokus, wo er ist.
 */
export function focusEditor(leaf: WorkspaceLeaf | null): void {
  const view = leaf?.view;
  if (view instanceof MarkdownView && view.getMode() === 'source') view.editorView.focus();
}
