import type { SyntaxNode } from '@lezer/common';
import { MycelNode } from './mycel-syntax';

/** Zitatzeichen am Zeilenanfang, die in Formelblöcken innerhalb eines Zitats stehen. */
const QUOTE_PREFIXES = /\n(?:[ \t]*>)+[ \t]?/g;

/**
 * Der TeX-Quelltext einer Formel (`InlineMath` oder `BlockMath`) ohne Begrenzer. `text` ist der
 * Text, auf den sich die Positionen des Knotens beziehen.
 */
export function mathSource(text: string, node: SyntaxNode): string {
  const marks = node.getChildren(MycelNode.MathMark);
  const from = marks[0]?.to ?? node.from;
  const to = marks.length > 1 ? (marks.at(-1)?.from ?? node.to) : node.to;
  let source = text.slice(from, to);
  if (insideQuote(node)) source = source.replace(QUOTE_PREFIXES, '\n');
  return source.trim();
}

function insideQuote(node: SyntaxNode): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.name === 'Blockquote') return true;
  }
  return false;
}
