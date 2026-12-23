import { describe, expect, it } from 'vitest';
import { mathBlockChange, ruleChange } from './insert-block';
import {
  headingChange,
  isLiteralAt,
  lineFormats,
  listChange,
  quoteChange,
  type ListFormat,
} from './line-format';
import { run, stateOf } from './marked-text.testing';

const list = (marked: string, format: ListFormat = 'bullet') =>
  run(marked, (state) => listChange(state, format));
const heading = (marked: string, level: number) =>
  run(marked, (state) => headingChange(state, level));
const quote = (marked: string) => run(marked, quoteChange);
/** Nur der Text, wo die Auswahl nicht zählt. */
const plain = (marked: string) => marked.replace(/[‹›]/g, '');

describe('listChange', () => {
  it('macht aus Zeilen eine Liste und wieder Text', () => {
    expect(list('Mil|ch')).toBe('- Mil|ch');
    expect(list('- Mil|ch')).toBe('Mil|ch');
    expect(list('|')).toBe('- |');
    expect(plain(list('‹Milch\n\nBrot›\nKäse'))).toBe('- Milch\n\n- Brot\nKäse');
    expect(plain(list('‹- Milch\n- Brot›'))).toBe('Milch\nBrot');
  });

  it('nimmt eine Zeile nicht mit, an deren Anfang die Auswahl endet', () => {
    expect(plain(list('‹Milch\n›Brot'))).toBe('- Milch\nBrot');
  });

  it('wandelt eine Liste in eine andere um und behält Kästchen', () => {
    expect(list('* Mil|ch', 'task')).toBe('* [ ] Mil|ch');
    expect(list('- [x] Mil|ch', 'bullet')).toBe('- Mil|ch');
    expect(list('- [x] Mil|ch', 'task')).toBe('Mil|ch');
    expect(plain(list('‹- [x] Milch\nBrot›', 'task'))).toBe('- [x] Milch\n- [ ] Brot');
    expect(plain(list('‹1. Milch\n2. Brot›'))).toBe('- Milch\n- Brot');
    expect(list('## Tit|el')).toBe('- Tit|el');
  });

  it('zählt durch, auch nach der Liste darüber', () => {
    expect(plain(list('‹Milch\nBrot\nKäse›', 'ordered'))).toBe('1. Milch\n2. Brot\n3. Käse');
    expect(list('4. Milch\nBro|t', 'ordered')).toBe('4. Milch\n5. Bro|t');
    expect(plain(list('‹- a\n  - b\n  - c\n- d›', 'ordered'))).toBe('1. a\n   1. b\n   2. c\n2. d');
  });

  it('rückt Unterpunkte nach, die sonst nicht mehr dazugehörten', () => {
    expect(list('- a|\n  - b\n    - c\n- d', 'ordered')).toBe('1. a|\n   - b\n     - c\n- d');
    expect(plain(list('‹- a\n  - b\n    - c›', 'ordered'))).toBe('1. a\n   1. b\n      1. c');
    // Mit Tab eingerückt passt es schon.
    expect(list('- a|\n\t- b', 'ordered')).toBe('1. a|\n\t- b');
  });

  it('nimmt den Einzug mit weg, aber nicht den eines einzelnen Unterpunkts', () => {
    expect(plain(list('‹- a\n    - b›'))).toBe('a\nb');
    expect(list('- a\n  - b|')).toBe('- a\n  b|');
  });

  it('arbeitet hinter Zitatzeichen und lässt Code und Tabellen in Ruhe', () => {
    expect(list('> Mil|ch')).toBe('> - Mil|ch');
    expect(plain(list('‹eins\n\n```\ncode\n```\n\n| a |\n| - |\n\nzwei›'))).toBe(
      '- eins\n\n```\ncode\n```\n\n| a |\n| - |\n\n- zwei',
    );
    expect(list('```\nco|de\n```')).toBe('```\nco|de\n```');
  });
});

describe('headingChange', () => {
  it('setzt, wechselt und entfernt die Ebene', () => {
    expect(heading('Tit|el', 2)).toBe('## Tit|el');
    expect(heading('## Tit|el', 3)).toBe('### Tit|el');
    expect(heading('## Tit|el', 2)).toBe('Tit|el');
    expect(heading('### Tit|el', 0)).toBe('Tit|el');
    expect(heading('Tit|el', 0)).toBe('Tit|el');
    expect(heading('|', 1)).toBe('# |');
  });

  it('ersetzt Listenzeichen und bleibt im Zitat', () => {
    expect(heading('- [ ] Tit|el', 2)).toBe('## Tit|el');
    expect(heading('> Tit|el', 2)).toBe('> ## Tit|el');
  });

  it('versteht unterstrichene Überschriften', () => {
    expect(lineFormats(stateOf('Tit|el\n===')).heading).toBe(1);
    expect(heading('Tit|el\n===\n\nText', 2)).toBe('## Tit|el\n\nText');
    expect(heading('Tit|el\n---\n\nText', 2)).toBe('Tit|el\n\nText');
  });
});

describe('quoteChange', () => {
  it('nimmt den ganzen Absatz ins Zitat und wieder heraus', () => {
    expect(quote('ei|ns\nzwei\n\ndrei')).toBe('> ei|ns\n> zwei\n\ndrei');
    expect(quote('> ei|ns\n> zwei\n\ndrei')).toBe('ei|ns\nzwei\n\ndrei');
    expect(quote('|')).toBe('> |');
  });

  it('hält ein Zitat über Leerzeilen zusammen', () => {
    expect(plain(quote('‹eins\n\nzwei›'))).toBe('> eins\n>\n> zwei');
    expect(plain(quote('‹> eins\n>\n> zwei›'))).toBe('eins\n\nzwei');
  });

  it('nimmt Code und Tabellen ganz auf und nur eine Ebene weg', () => {
    expect(plain(quote('‹Text\n\n```\nco›de\n```'))).toBe('> Text\n>\n> ```\n> code\n> ```');
    expect(quote('> > ei|ns')).toBe('> ei|ns');
    expect(quote('- ei|ns')).toBe('> - ei|ns');
  });

  it('lässt Eigenschaften aus', () => {
    expect(plain(quote('‹---\na: 1\n---\n\nText›'))).toMatch(/^---\na: 1\n---\n/);
  });
});

describe('lineFormats', () => {
  it('nennt nur, was für alle Zeilen gilt', () => {
    expect(lineFormats(stateOf('> - [ ] ei|ns'))).toEqual({
      list: 'task',
      heading: 0,
      quote: true,
    });
    expect(lineFormats(stateOf('‹- eins\n\n- zwei›')).list).toBe('bullet');
    expect(lineFormats(stateOf('‹- eins\n1. zwei›')).list).toBeNull();
    expect(lineFormats(stateOf('### ei|ns')).heading).toBe(3);
    expect(lineFormats(stateOf('‹# eins\nzwei›')).heading).toBe(0);
  });

  it('erkennt Code, Formeln und Eigenschaften', () => {
    const literal = (marked: string) => {
      const state = stateOf(marked);
      return isLiteralAt(state, state.selection.main.head);
    };
    expect(literal('```\nco|de\n```')).toBe(true);
    expect(literal('$$\nx|\n$$')).toBe(true);
    expect(literal('---\na: |1\n---\n')).toBe(true);
    expect(literal('Text `co|de`')).toBe(false);
  });
});

describe('Blöcke einfügen', () => {
  it('trennt die Linie vom Text, sonst würde er zur Überschrift', () => {
    expect(run('ei|ns\nzwei', ruleChange)).toBe('eins\n\n---\n|\n\nzwei');
    expect(run('eins\n|', ruleChange)).toBe('eins\n\n---\n|');
    // `---` in der ersten Zeile begänne die Eigenschaften.
    expect(run('|', ruleChange)).toBe('\n---\n|');
  });

  it('setzt eine Formel in eigene Zeilen', () => {
    expect(run('|', mathBlockChange)).toBe('$$\n|\n$$\n');
    expect(run('eins|', mathBlockChange)).toBe('eins\n\n$$\n|\n$$\n');
    expect(run('‹x^2›', mathBlockChange)).toBe('$$\nx^2|\n$$');
    expect(run('Es gilt ‹x^2› hier', mathBlockChange)).toBe('Es gilt \n\n$$\nx^2|\n$$\n\n hier');
  });
});
