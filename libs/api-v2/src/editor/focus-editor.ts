import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { MarkdownView } from './markdown-view';

/**
 * Setzt den Fokus in die Notiz eines Tabs, etwa nach dem Öffnen oder Anlegen: beim Bearbeiten den
 * Cursor in den Text, damit man gleich losschreiben kann, sonst in die Leseansicht, damit die
 * Pfeiltasten scrollen. Andere Views lässt es in Ruhe.
 */
export function focusEditor(leaf: WorkspaceLeaf | null): void {
  if (leaf?.view instanceof MarkdownView) leaf.view.focus();
}
