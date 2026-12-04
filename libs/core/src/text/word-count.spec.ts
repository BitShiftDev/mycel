import { describe, expect, it } from 'vitest';
import { countNote, countText, readingMinutes } from './word-count';

describe('countText', () => {
  it('zählt Wörter und Zeichen', () => {
    expect(countText('Ein kurzer Satz.')).toEqual({
      words: 3,
      characters: 16,
      charactersWithoutSpaces: 14,
    });
  });

  it('übergeht Markdown-Zeichen', () => {
    expect(countText('# Titel\n\n- **fett** und _kursiv_\n> Zitat').words).toBe(5);
  });

  it('hält Wörter mit Apostroph, Bindestrich und Dezimalpunkt zusammen', () => {
    expect(countText('don’t E-Mail 3.5 Ende.').words).toBe(4);
  });

  it('zählt Umlaute und Akzente als Teil des Worts', () => {
    expect(countText('Größe café naïve').words).toBe(3);
  });

  it('zählt chinesische und japanische Zeichen einzeln', () => {
    expect(countText('你好世界').words).toBe(4);
    expect(countText('Mycel ありがとう').words).toBe(6);
  });

  it('zählt Zeichen außerhalb der BMP einmal', () => {
    expect(countText('a😀b').characters).toBe(3);
  });

  it('liefert für leeren Text null', () => {
    expect(countText('')).toEqual({ words: 0, characters: 0, charactersWithoutSpaces: 0 });
  });
});

describe('countNote', () => {
  it('lässt die Frontmatter weg', () => {
    expect(countNote('---\ntitel: Langer Titel\ntags: [a, b]\n---\nZwei Wörter').words).toBe(2);
  });

  it('erkennt leere Frontmatter', () => {
    expect(countNote('---\n---\nText').words).toBe(1);
  });

  it('lässt eine Trennlinie mitten im Text stehen', () => {
    expect(countNote('Eins\n---\nZwei').words).toBe(2);
  });
});

describe('readingMinutes', () => {
  it('rundet und nennt mindestens eine Minute', () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(450)).toBe(2);
    expect(readingMinutes(1000)).toBe(5);
  });
});
