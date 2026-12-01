import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { MycelNode } from '../syntax/mycel-syntax';

/**
 * Ziel des Wiki-Links oder der Einbettung an einer Stelle im Editor, etwa `Notiz#Abschnitt`;
 * `null`, wenn dort keiner steht. Für die Seitenvorschau beim Hovern im Editor (Bauplan 5, P2).
 */
export function internalLinkAt(state: EditorState, pos: number): string | null {
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side);
    while (node && node.name !== MycelNode.WikiLink && node.name !== MycelNode.Embed) {
      node = node.parent;
    }
    const target = node?.getChild(MycelNode.WikiLinkTarget);
    if (target) {
      const text = state.sliceDoc(target.from, target.to).trim();
      if (text !== '') return text;
    }
  }
  return null;
}
