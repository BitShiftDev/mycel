import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { mycelMarkdownLanguage } from './markdown-language';
import { tokenClassNodeProp } from './token-class';

/** Alle Knoten mit einer Token-Klasse, als `Klasse:Text`. */
function tokens(doc: string): string[] {
  const state = EditorState.create({ doc, extensions: mycelMarkdownLanguage() });
  const result: string[] = [];
  ensureSyntaxTree(state, doc.length, 5000)!.iterate({
    enter: (node) => {
      const tokenClass = node.type.prop(tokenClassNodeProp);
      if (tokenClass) result.push(`${tokenClass}:${doc.slice(node.from, node.to)}`);
    },
  });
  return result;
}

describe('Token-Klassen im Syntaxbaum', () => {
  it('kennzeichnet den Inhalt von Inline-Code ohne Backticks', () => {
    expect(tokens('Heute `= date(today)` und ``a ` b``')).toEqual([
      'inline-code:= date(today)',
      'inline-code:a ` b',
    ]);
    expect(tokens('# Titel `= this.name`\n\n- [ ] `$= 1`')).toEqual([
      'inline-code:= this.name',
      'inline-code:$= 1',
    ]);
  });

  it('lässt offene Backticks und Codeblöcke in Ruhe', () => {
    expect(tokens('Nur `` offen und `ungleich')).toEqual([]);
    expect(tokens('```js\n`x`\n```')).toEqual([]);
  });
});
