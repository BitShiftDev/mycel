import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { MycelNode } from '../syntax/mycel-syntax';

/** Ein Link oder Tag im Text, wie ihn ein Klick öffnen würde; Offsets im Dokument. */
export interface ClickableToken {
  readonly type: 'internal-link' | 'external-link' | 'tag';
  /** Linkziel, Adresse oder Tag samt `#`. */
  readonly text: string;
  /** Angezeigter Text eines Links, falls er vom Ziel abweicht. */
  readonly displayText?: string;
  readonly from: number;
  readonly to: number;
}

/** Beginnt mit einem Schema wie `https:` oder `mailto:`; ein Laufwerk (`C:`) zählt nicht. */
const SCHEME = /^[a-z][a-z0-9+.-]+:/i;

const TOKEN_NODES = new Set<string>([
  MycelNode.WikiLink,
  MycelNode.Embed,
  MycelNode.Hashtag,
  'Link',
  'Image',
  'Autolink',
  'URL',
]);

/**
 * Link oder Tag an einer Stelle im Editor; `null`, wenn dort keiner steht. Grundlage für
 * `editor.getClickableTokenAt` der Kompatibilitätsschicht (Bauplan 6.2, Stufe 3).
 */
export function clickableTokenAt(state: EditorState, pos: number): ClickableToken | null {
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side);
    // Eine Adresse in `[Text](Adresse)` gehört zum ganzen Link.
    while (node && (!TOKEN_NODES.has(node.name) || isPartOfLink(node))) node = node.parent;
    const token = node && tokenOf(state, node);
    if (token) return token;
  }
  return null;
}

function isPartOfLink(node: SyntaxNode): boolean {
  const parent = node.parent?.name;
  return node.name === 'URL' && (parent === 'Link' || parent === 'Image' || parent === 'Autolink');
}

function tokenOf(state: EditorState, node: SyntaxNode): ClickableToken | null {
  const text = (part: SyntaxNode) => state.sliceDoc(part.from, part.to).trim();
  switch (node.name) {
    case MycelNode.Hashtag:
      return { type: 'tag', text: text(node), from: node.from, to: node.to };
    case MycelNode.WikiLink:
    case MycelNode.Embed: {
      const target = node.getChild(MycelNode.WikiLinkTarget);
      if (!target || text(target) === '') return null;
      const alias = node.getChild(MycelNode.WikiLinkAlias);
      return {
        type: 'internal-link',
        text: text(target),
        ...(alias ? { displayText: text(alias) } : {}),
        from: target.from,
        to: (alias ?? target).to,
      };
    }
    case 'URL':
      return { type: 'external-link', text: text(node), from: node.from, to: node.to };
    default: {
      const url = node.getChild('URL');
      if (!url) return null;
      const address = text(url).replace(/^<|>$/g, '');
      if (address === '') return null;
      const external = SCHEME.test(address);
      const label = node.name === 'Autolink' ? '' : labelOf(state, node);
      return {
        type: external ? 'external-link' : 'internal-link',
        text: external ? address : decoded(address),
        ...(label ? { displayText: label } : {}),
        from: node.from,
        to: node.to,
      };
    }
  }
}

/** Der Text zwischen den ersten beiden Klammern von `[Text](Adresse)`. */
function labelOf(state: EditorState, node: SyntaxNode): string {
  const [open, close] = node.getChildren('LinkMark');
  return open && close ? state.sliceDoc(open.to, close.from).trim() : '';
}

function decoded(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}
