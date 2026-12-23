import { describe, expect, it } from 'vitest';
import { parseDeck, parseFlashcardCsv, parseFlashcardNote } from './flashcards';

describe('parseFlashcardNote', () => {
  it('liest Frage und Antwort aus geschachtelten Callouts', () => {
    const text = [
      '# Karten',
      '',
      '> [!question] Was ist $a^2$?',
      '> > [!success]- Antwort',
      '> > Eine **Fläche**:',
      '> > - Quadrat',
      '> >',
      '> > *Quelle: Folie 3*',
      '',
      '> [!info] Kein Kärtchen',
      '> Text',
      '',
      '> [!question]- Zweite?',
      '> Ohne inneres Callout.',
    ].join('\n');
    expect(parseFlashcardNote(text)).toEqual([
      { question: 'Was ist $a^2$?', answer: 'Eine **Fläche**:\n- Quadrat\n\n*Quelle: Folie 3*' },
      { question: 'Zweite?', answer: 'Ohne inneres Callout.' },
    ]);
  });

  it('nimmt Zeilen vor der Antwort zur Frage und trennt Karten ohne Leerzeile', () => {
    const text = [
      '> [!question] Was gibt das aus?',
      '> `print(1)`',
      '> > [!success]- Antwort',
      '> > 1',
      '> [!question] Und das?',
      '> > [!success]- Antwort',
      '> > 2',
    ].join('\r\n');
    expect(parseFlashcardNote(text)).toEqual([
      { question: 'Was gibt das aus?\n`print(1)`', answer: '1' },
      { question: 'Und das?', answer: '2' },
    ]);
  });

  it('lässt Karten ohne Antwort aus', () => {
    expect(parseFlashcardNote('> [!question] Offen?')).toEqual([]);
  });
});

describe('parseFlashcardCsv', () => {
  it('liest Felder mit Komma, Umbruch und Anführungszeichen', () => {
    const text = '\uFEFFFrage,Antwort\r\n"A, B?","1. x\n2. ""y"""\r\nC?,D\r\n\r\n';
    expect(parseFlashcardCsv(text)).toEqual([
      { question: 'A, B?', answer: '1. x\n2. "y"' },
      { question: 'C?', answer: 'D' },
    ]);
  });

  it('erkennt Semikolons und lässt halbe Zeilen aus', () => {
    expect(parseFlashcardCsv('A?;B, C\nnur Frage;')).toEqual([{ question: 'A?', answer: 'B, C' }]);
  });
});

it('wählt den Leser nach der Endung', () => {
  expect(parseDeck('a.csv', 'A?,B')).toHaveLength(1);
  expect(parseDeck('a.md', 'A?,B')).toEqual([]);
});
