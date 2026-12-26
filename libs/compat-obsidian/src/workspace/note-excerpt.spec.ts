import { textChanges } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import { editableNote, excerptOf, followNote, joinNote } from './note-excerpt';

function edited(data: string, subpath: string, text: string): string {
  return joinNote({ ...editableNote(data, subpath)!, text }).data;
}

describe('Ausschnitte einer Notiz', () => {
  it('trennt die Überschrift vom Text', () => {
    expect(excerptOf('# A\nText\n# B\n', '#A')).toEqual({ heading: '# A\n', text: 'Text\n' });
    expect(excerptOf('# A\n', '#Fehlt')).toEqual({ heading: '', text: '' });
    expect(editableNote('# A\n', '#Fehlt')).toBeNull();
  });

  it('lässt Eigenschaften und die Lücke vor dem nächsten Abschnitt draußen', () => {
    expect(editableNote('---\na: 1\n---\nText\n', '')).toEqual({
      before: '---\na: 1\n---\n',
      text: 'Text\n',
      after: '',
    });
    expect(editableNote('# A\nText\n\n# B\n', '#A')).toEqual({
      before: '# A\n',
      text: 'Text',
      after: '\n\n# B\n',
    });
  });

  it('hält den Text auf eigenen Zeilen', () => {
    expect(edited('# A', '#A', 'Neu')).toBe('# A\nNeu');
    expect(edited('# A\n# B\n', '#A', 'Neu')).toBe('# A\nNeu\n# B\n');
    expect(edited('# A\n\n# B\n', '#A', 'Neu')).toBe('# A\nNeu\n# B\n');
    expect(edited('# A\nText\n\n# B\n', '#A', '')).toBe('# A\n\n\n# B\n');
    expect(edited('---\na: 1\n---', '', 'Neu')).toBe('---\na: 1\n---\nNeu');
    expect(edited('Eins\n\nZwei ^x\n\nDrei', '#^x', 'Neu ^x')).toBe('Eins\n\nNeu ^x\n\nDrei');
  });

  it.each([
    [
      'davor',
      '# 0\n# A\nText\n\n# B\n',
      { before: '# 0\n# A\n', text: 'Text', after: '\n\n# B\n' },
    ],
    ['darin', '# A\nText neu\n\n# B\n', { before: '# A\n', text: 'Text neu', after: '\n\n# B\n' }],
    [
      'am Anfang',
      '# A\nDer Text\n\n# B\n',
      { before: '# A\n', text: 'Der Text', after: '\n\n# B\n' },
    ],
    ['danach', '# A\nText\n\n# B\nx\n', { before: '# A\n', text: 'Text', after: '\n\n# B\nx\n' }],
  ])('folgt Änderungen %s', (_name, data, expected) => {
    const joined = joinNote(editableNote('# A\nText\n\n# B\n', '#A')!);
    expect(followNote(joined, textChanges(joined.data, data), data)).toEqual(expected);
  });

  it('nimmt am Ende einer ganzen Notiz auch Angehängtes auf', () => {
    const joined = joinNote(editableNote('Text', '')!);
    const data = 'Text\nmehr';
    expect(followNote(joined, textChanges(joined.data, data), data).text).toBe(data);
  });
});
