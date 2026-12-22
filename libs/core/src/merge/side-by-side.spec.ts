import { describe, expect, it } from 'vitest';
import { sideBySide, takeChange, type SideChange } from './side-by-side';

const MINE = 'Kopf\nmeins\nMitte\nEnde';
const THEIRS = 'Kopf\nfremd 1\nfremd 2\nMitte\nEnde\nneu';

describe('sideBySide', () => {
  it('stellt verschiedene Stellen gegenüber', () => {
    expect(sideBySide(MINE, THEIRS)).toEqual([
      { kind: 'same', lines: ['Kopf'] },
      { kind: 'change', index: 0, mine: ['meins'], theirs: ['fremd 1', 'fremd 2'] },
      { kind: 'same', lines: ['Mitte', 'Ende'] },
      { kind: 'change', index: 1, mine: [], theirs: ['neu'] },
    ]);
  });

  it('lässt lange gleiche Abschnitte aus und zählt sie', () => {
    const same = Array.from({ length: 10 }, (_, i) => String(i));
    const text = (word: string) => [...same, word, ...same, word, ...same].join('\n');
    expect(
      sideBySide(text('a'), text('b'), 2).map((row) => ('count' in row ? row.count : row.kind)),
    ).toEqual([8, 'same', 'change', 'same', 6, 'same', 'change', 'same', 8]);
    expect(sideBySide('a', 'a')).toEqual([{ kind: 'same', lines: ['a'] }]);
  });
});

describe('takeChange', () => {
  it('ersetzt oder ergänzt genau eine Stelle', () => {
    expect(takeChange(MINE, THEIRS, 0, 'replace')).toBe('Kopf\nfremd 1\nfremd 2\nMitte\nEnde');
    expect(takeChange(MINE, THEIRS, 0, 'append')).toBe(
      'Kopf\nmeins\nfremd 1\nfremd 2\nMitte\nEnde',
    );
    expect(takeChange(MINE, THEIRS, 1, 'replace')).toBe(`${MINE}\nneu`);
  });

  it('führt Stelle für Stelle zur anderen Fassung und behält die eigenen Zeilenenden', () => {
    let text = MINE.replaceAll('\n', '\r\n');
    const changes = () =>
      sideBySide(text, THEIRS).filter((row): row is SideChange => row.kind === 'change');
    while (changes().length > 0) text = takeChange(text, THEIRS, 0, 'replace');
    expect(text).toBe(THEIRS.replaceAll('\n', '\r\n'));
  });
});
