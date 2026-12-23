import { describe, expect, it } from 'vitest';
import { conflictPath, parseConflictPath } from './conflict-name';
import { diffLines, textChanges } from './line-diff';
import { keepMine, mergeText } from './merge-text';
import { restoreLineEndings } from './restore-line-endings';

const BASE = 'eins\nzwei\ndrei\nvier\nfünf';

/** Kleiner Zufallsgenerator mit festem Startwert, damit Fehlschläge wiederholbar sind. */
function randomFrom(seed: number): (max: number) => number {
  let state = seed;
  return (max) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * max);
  };
}

function applyChanges(text: string, changes: ReturnType<typeof textChanges>): string {
  let result = '';
  let position = 0;
  for (const { from, to, insert } of changes) {
    expect(from).toBeGreaterThanOrEqual(position);
    result += text.slice(position, from) + insert;
    position = to;
  }
  return result + text.slice(position);
}

describe('mergeText', () => {
  it('nimmt Änderungen an verschiedenen Stellen von beiden Seiten', () => {
    expect(
      mergeText(BASE, BASE.replace('eins', 'EINS'), BASE.replace('fünf', 'FÜNF\nsechs')),
    ).toEqual({ text: 'EINS\nzwei\ndrei\nvier\nFÜNF\nsechs', conflict: false });
  });

  it('führt auch benachbarte Zeilen zusammen, etwa zwei abgehakte Aufgaben', () => {
    expect(mergeText('- [ ] a\n- [ ] b', '- [x] a\n- [ ] b', '- [ ] a\n- [x] b\n- [ ] c')).toEqual({
      text: '- [x] a\n- [x] b\n- [ ] c',
      conflict: false,
    });
  });

  it('behält Löschungen beider Seiten', () => {
    expect(mergeText(BASE, 'zwei\ndrei\nvier\nfünf', 'eins\nzwei\ndrei\nvier')).toEqual({
      text: 'zwei\ndrei\nvier',
      conflict: false,
    });
  });

  it('meldet dieselbe Stelle als Konflikt, behält dort die eigene Fassung und nimmt den Rest', () => {
    const mine = BASE.replace('zwei', 'meins');
    const theirs = BASE.replace('zwei', 'fremd').replace('fünf', 'FÜNF');
    expect(mergeText(BASE, mine, theirs)).toEqual({
      text: 'eins\nmeins\ndrei\nvier\nFÜNF',
      conflict: true,
    });
  });

  it('meldet Ändern gegen Löschen und verschiedene Einfügungen an einer Stelle', () => {
    expect(mergeText('a\nb\nc', 'a\nB\nc', 'a\nc')).toEqual({ text: 'a\nB\nc', conflict: true });
    expect(mergeText('a', 'a\nmeins', 'a\nfremd')).toEqual({ text: 'a\nmeins', conflict: true });
  });

  it('erkennt dieselbe Änderung auf beiden Seiten', () => {
    expect(mergeText('a\nb\nc', 'a\nX\nc\nm', 'T\na\nX\nc')).toEqual({
      text: 'T\na\nX\nc\nm',
      conflict: false,
    });
  });

  it('hält andere Zeilenenden nicht für eine Änderung', () => {
    expect(mergeText('a\r\nb', 'a\nB', 'a\r\nb')).toEqual({ text: 'a\nB', conflict: false });
    expect(mergeText('a\nb', 'a\nB', 'A\r\nb')).toEqual({ text: 'A\nB', conflict: false });
  });

  it('kommt mit völlig verschiedenen großen Texten zurecht', () => {
    const lines = (name: string) =>
      Array.from({ length: 5000 }, (_, i) => `${name}${i}`).join('\n');
    const mine = lines('m');
    expect(mergeText(lines('b'), mine, lines('t'))).toEqual({ text: mine, conflict: true });
  });

  it('verliert ohne Konflikt keine Änderung', () => {
    // Jede Seite fügt nur eigene, eindeutige Zeilen ein oder ersetzt welche.
    const random = randomFrom(7);
    for (let round = 0; round < 500; round++) {
      const base = Array.from({ length: 1 + random(12) }, () => 'abc'[random(3)]!);
      const edit = (mark: string) => {
        const lines = [...base];
        for (let i = 0; i < 1 + random(3); i++) {
          lines.splice(random(lines.length + 1), random(2), `${mark}${i}`);
        }
        return lines;
      };
      const mine = edit('m');
      const theirs = edit('t');
      const { text, conflict } = mergeText(base.join('\n'), mine.join('\n'), theirs.join('\n'));
      const result = text.split('\n');
      const marks = (lines: string[], mark: string) => lines.filter((l) => l.startsWith(mark));
      expect(marks(result, 'm')).toEqual(marks(mine, 'm'));
      if (!conflict) expect(marks(result, 't')).toEqual(marks(theirs, 't'));
    }
  });
});

describe('keepMine', () => {
  it('meldet nur echte fremde Änderungen', () => {
    expect(keepMine('a', 'b', 'a')).toEqual({ text: 'b', conflict: false });
    expect(keepMine('a', 'b', 'b')).toEqual({ text: 'b', conflict: false });
    expect(keepMine('a', 'b', 'c')).toEqual({ text: 'b', conflict: true });
  });
});

describe('textChanges', () => {
  it('ändert nur, was verschieden ist', () => {
    expect(textChanges('Titel\nMitte\nEnde', 'Titel!\nMitte\nein Ende')).toEqual([
      { from: 5, to: 5, insert: '!' },
      { from: 12, to: 12, insert: 'ein ' },
    ]);
  });

  it('ergibt angewendet immer den neuen Text', () => {
    const random = randomFrom(3);
    const text = () => Array.from({ length: random(9) }, () => ['', 'a', 'b', 'ab'][random(4)]);
    for (let round = 0; round < 1000; round++) {
      const [a, b] = [text().join('\n'), text().join('\n')];
      expect(applyChanges(a, textChanges(a, b))).toBe(b);
    }
  });

  it('trennt Bereiche durch mindestens eine gleiche Zeile', () => {
    expect(diffLines(['a', 'b', 'c', 'd'], ['A', 'b', 'C', 'D'])).toEqual([
      { from: 0, to: 1, lines: ['A'] },
      { from: 2, to: 4, lines: ['C', 'D'] },
    ]);
  });
});

describe('conflictPath', () => {
  const day = new Date(2026, 11, 2, 23, 59);

  it('nennt Gerät und Tag neben der Datei', () => {
    expect(conflictPath('Ordner/Notiz.md', 'Laptop', day)).toBe(
      'Ordner/Notiz (Konflikt, Laptop, 2026-12-02).md',
    );
    expect(conflictPath('Notiz.md', 'Laptop', day, 2)).toBe(
      'Notiz (Konflikt, Laptop, 2026-12-02) 2.md',
    );
  });

  it('entfernt Zeichen, die Dateinamen oder Links stören, und kürzt zu lange Namen', () => {
    expect(conflictPath('a.md', 'Büro/PC: [1]', day)).toBe(
      'a (Konflikt, Büro PC 1, 2026-12-02).md',
    );
    expect(conflictPath('a.md', ' ', day)).toContain('dieses Gerät');
    const long = conflictPath(`x/${'ä'.repeat(125)}.md`, 'Laptop', day, 12);
    expect(new TextEncoder().encode(long.slice(2)).byteLength).toBeLessThanOrEqual(255);
  });
});

describe('parseConflictPath', () => {
  it.each([
    ['Ordner/Notiz.md', 'Timos Laptop (alt)', 1],
    ['a.tar.gz', 'PC', 2],
    ['LICENSE', 'PC, Büro', 1],
    [conflictPath('Notiz.md', 'Handy', new Date(2026, 0, 2)), 'PC', 3],
  ])('liest zurück, was conflictPath aus %j macht', (original, device, attempt) => {
    const path = conflictPath(original, device, new Date(2026, 11, 22), attempt);
    expect(parseConflictPath(path)).toEqual({ original, device, day: '2026-12-22' });
  });

  it('hält andere Namen nicht für Konflikte', () => {
    for (const path of ['Notiz.md', 'Der (Konflikt, damals).md', 'Notiz (Konflikt, PC, bald).md']) {
      expect(parseConflictPath(path)).toBeNull();
    }
  });
});

describe('restoreLineEndings', () => {
  it('gibt dem Text die Zeilenenden der Datei zurück', () => {
    expect(restoreLineEndings('a\nneu\nb\n', 'a\r\nb\r\n')).toBe('a\r\nneu\r\nb\r\n');
    expect(restoreLineEndings('a\nb', 'a\nc')).toBe('a\nb');
    expect(restoreLineEndings('', 'a\r\n')).toBe('');
  });

  it('lässt bei gemischten Zeilenenden unveränderte Zeilen, wie sie sind', () => {
    const file = 'a\r\nb\nc\r\nd\r\ne';
    expect(restoreLineEndings('a\nb\nc\nd\ne', file)).toBe(file);
    expect(restoreLineEndings('a\nb\nneu\nd\ne\nf', file)).toBe('a\r\nb\nneu\r\nd\r\ne\r\nf');
  });
});
