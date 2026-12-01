import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { internalLinkAt } from './internal-link-at';
import { mycelMarkdownLanguage } from './markdown-language';

function stateOf(doc: string): EditorState {
  const state = EditorState.create({ doc, extensions: [mycelMarkdownLanguage()] });
  ensureSyntaxTree(state, doc.length, 1000);
  return state;
}

describe('internalLinkAt', () => {
  it('liefert das Ziel von Wiki-Links und Einbettungen, auch mit Alias', () => {
    const doc = 'Siehe [[Notiz#Teil|hier]] und ![[Bild.png]].';
    const state = stateOf(doc);
    expect(internalLinkAt(state, doc.indexOf('Notiz') + 2)).toBe('Notiz#Teil');
    expect(internalLinkAt(state, doc.indexOf('hier') + 1)).toBe('Notiz#Teil');
    expect(internalLinkAt(state, doc.indexOf('Bild') + 1)).toBe('Bild.png');
  });

  it('liefert außerhalb von Links null', () => {
    const doc = 'Text [Markdown](Ziel.md) [[A]]';
    const state = stateOf(doc);
    expect(internalLinkAt(state, 2)).toBeNull();
    expect(internalLinkAt(state, doc.indexOf('Markdown'))).toBeNull();
  });
});
