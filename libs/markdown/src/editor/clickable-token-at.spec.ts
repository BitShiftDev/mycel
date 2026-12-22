import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { clickableTokenAt } from './clickable-token-at';
import { mycelMarkdownLanguage } from './markdown-language';

function tokenAt(textWithCursor: string) {
  const pos = textWithCursor.indexOf('¦');
  const doc = textWithCursor.replace('¦', '');
  const state = EditorState.create({ doc, extensions: [mycelMarkdownLanguage()] });
  const token = clickableTokenAt(state, pos);
  return token && { ...token, source: doc.slice(token.from, token.to) };
}

describe('clickableTokenAt', () => {
  it('findet Wiki-Links mit Ziel und Anzeigetext', () => {
    expect(tokenAt('siehe [[Notiz#Ab¦schnitt|dort]] weiter')).toMatchObject({
      type: 'internal-link',
      text: 'Notiz#Abschnitt',
      displayText: 'dort',
      source: 'Notiz#Abschnitt|dort',
    });
    expect(tokenAt('![[Bi¦ld.png]]')).toMatchObject({ type: 'internal-link', text: 'Bild.png' });
  });

  it('unterscheidet Adressen im Netz von Pfaden im Vault', () => {
    expect(tokenAt('[Se¦ite](https://example.org/a)')).toMatchObject({
      type: 'external-link',
      text: 'https://example.org/a',
      displayText: 'Seite',
    });
    expect(tokenAt('[Text](Meine%20No¦tiz.md)')).toMatchObject({
      type: 'internal-link',
      text: 'Meine Notiz.md',
    });
    expect(tokenAt('Adresse https://exam¦ple.org im Text')).toMatchObject({
      type: 'external-link',
      text: 'https://example.org',
    });
  });

  it('findet Tags und sonst nichts', () => {
    expect(tokenAt('ein #ta¦g/unter hier')).toMatchObject({ type: 'tag', text: '#tag/unter' });
    expect(tokenAt('nur T¦ext')).toBeNull();
  });
});
