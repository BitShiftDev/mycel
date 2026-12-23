import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

const CODE =
  /^(?:InlineCode|FencedCode|CodeBlock|CodeText|CodeMark|InlineMath|BlockMath|MathMark)$/;

/**
 * Ob an der Stelle Text steht und nicht Code oder eine Formel; dort heißen `[[` und `#` etwas
 * anderes. Mit `properties: false` zählt auch der Eigenschaften-Block am Anfang nicht als Text.
 */
export function isProseAt(
  state: EditorState,
  pos: number,
  { properties = true }: { readonly properties?: boolean } = {},
): boolean {
  const innermost = syntaxTree(state).resolveInner(pos, -1);
  for (let node: typeof innermost | null = innermost; node; node = node.parent) {
    if (CODE.test(node.name) || (!properties && node.name === 'Frontmatter')) return false;
  }
  return true;
}
