import { describe, expect, it } from 'vitest';
import { wordCountLabel } from './word-count-label';

describe('wordCountLabel', () => {
  const note = { words: 1234, characters: 7890, charactersWithoutSpaces: 6500 };

  it('nennt Wörter und Zeichen der Notiz', () => {
    const label = wordCountLabel(note, null);
    expect(label.text).toBe('1.234 Wörter · 7.890 Zeichen');
    expect(label.detail).toContain('6.500 ohne Leerzeichen');
    expect(label.detail).toContain('Lesezeit etwa 6 Minuten');
  });

  it('nutzt die Einzahl', () => {
    const label = wordCountLabel({ words: 1, characters: 1, charactersWithoutSpaces: 1 }, null);
    expect(label.text).toBe('1 Wort · 1 Zeichen');
    expect(label.detail).toContain('etwa 1 Minute');
  });

  it('zählt die Auswahl und nennt das Ganze dazu', () => {
    const label = wordCountLabel(note, { words: 12, characters: 80, charactersWithoutSpaces: 68 });
    expect(label.text).toBe('Auswahl: 12 Wörter · 80 Zeichen von 1.234');
    expect(label.detail).toMatch(/^Auswahl: 12 Wörter · 80 Zeichen\. Ganze Notiz: 1\.234 Wörter/);
  });
});
