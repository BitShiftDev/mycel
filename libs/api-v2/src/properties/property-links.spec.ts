import { describe, expect, it } from 'vitest';
import { splitPropertyLinks } from './property-links';

describe('splitPropertyLinks', () => {
  it('liefert ohne Link null', () => {
    expect(splitPropertyLinks('Text ohne Link')).toBeNull();
    expect(splitPropertyLinks('[nur] [[]]')).toBeNull();
  });

  it('teilt Text und Links, mit Alias und Abschnitt', () => {
    expect(splitPropertyLinks('a [[Ziel|Anzeige]] b [[Notiz#Teil]]')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'link', linktext: 'Ziel', display: 'Anzeige' },
      { kind: 'text', text: ' b ' },
      { kind: 'link', linktext: 'Notiz#Teil', display: 'Notiz > Teil' },
    ]);
  });

  it('nimmt Einbettungen als Link und einen leeren Alias als fehlend', () => {
    expect(splitPropertyLinks('![[Bild.png|]]')).toEqual([
      { kind: 'link', linktext: 'Bild.png', display: 'Bild.png' },
    ]);
  });

  it('zeigt Links nur auf einen Abschnitt mit dem Abschnitt', () => {
    expect(splitPropertyLinks('[[#Teil]]')).toEqual([
      { kind: 'link', linktext: '#Teil', display: 'Teil' },
    ]);
  });
});
