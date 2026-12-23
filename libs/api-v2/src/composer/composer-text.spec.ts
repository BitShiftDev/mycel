import { extractMetadata } from '@mycel/markdown';
import moment from 'moment';
import { describe, expect, it } from 'vitest';
import {
  applyComposerTemplate,
  headingSectionAt,
  mergeNoteText,
  movesWithRange,
  noteNameFromText,
  noteNameProblem,
  retargetLinks,
  rewriteReference,
} from './composer-text';
import { noteComposerSettingsFromJson } from './note-composer-settings';

describe('rewriteReference', () => {
  const to = (path: string, subpath = '') => ({ path, subpath });

  it('behält Alias, Einbettung und Tabellenstrich bei Wiki-Links', () => {
    expect(rewriteReference('[[Alt]]', to('Neu'))).toBe('[[Neu]]');
    expect(rewriteReference('![[Alt#A|Text]]', to('Neu', '#A'))).toBe('![[Neu#A|Text]]');
    expect(rewriteReference('[[Alt\\|Text]]', to('Neu'))).toBe('[[Neu\\|Text]]');
    expect(rewriteReference('[[Alt#A]]', to('', '#A'))).toBe('[[#A]]');
  });

  it('kodiert Markdown-Links und behält Endung und Titel', () => {
    expect(rewriteReference('[x](Alt.md#A%20b "T")', to('Neu er', '#A b'))).toBe(
      '[x](Neu%20er.md#A%20b "T")',
    );
    expect(rewriteReference('![x](<alt bild.png>)', to('neu bild.png'))).toBe(
      '![x](<neu bild.png>)',
    );
    expect(rewriteReference('[quelle]', to('Neu'))).toBeNull();
  });
});

describe('retargetLinks', () => {
  it('ändert Verweise in Text und Frontmatter, aber nicht in Code', () => {
    const text = '---\nup: "[[Alt]]" # bleibt\n---\n[[Alt]] `[[Alt]]` [a](Alt.md) [[Andere]]\n';
    expect(
      retargetLinks(text, ({ path }) =>
        path === 'Alt' || path === 'Alt.md' ? { path: 'Neu', subpath: '' } : null,
      ),
    ).toBe('---\nup: "[[Neu]]" # bleibt\n---\n[[Neu]] `[[Alt]]` [a](Neu.md) [[Andere]]\n');
  });
});

describe('mergeNoteText', () => {
  it('hängt den Text an und vereinigt Eigenschaften', () => {
    const target = '---\ntags: [a]\nstatus: offen\n---\nZiel\n';
    const source = '---\ntags: [b]\nstatus: fertig\n---\n\nQuelle\n';
    expect(mergeNoteText(target, source)).toBe(
      '---\ntags:\n  - a\n  - b\nstatus: offen\n---\nZiel\n\nQuelle\n',
    );
  });

  it('stellt auf Wunsch voran und lässt unveränderte Frontmatter, wie sie ist', () => {
    const target = '---\ntags: [a] # Kommentar\n---\nZiel';
    expect(mergeNoteText(target, 'Quelle', true)).toBe(
      '---\ntags: [a] # Kommentar\n---\nQuelle\n\nZiel\n',
    );
    expect(mergeNoteText('', 'Quelle\n')).toBe('Quelle\n');
    expect(mergeNoteText('Ziel\n', '')).toBe('Ziel\n');
  });

  it('verliert keine kaputte Frontmatter', () => {
    expect(mergeNoteText('Ziel', '---\n: [\n---\nText')).toBe('Ziel\n\n---\n: [\n---\nText\n');
  });
});

describe('applyComposerTemplate', () => {
  const context = { title: 'Neu', date: moment('2026-01-02'), dateFormat: 'YYYY', timeFormat: '' };

  it('setzt Titel, Datum und Inhalt ein', () => {
    const template = '# {{newTitle}} aus {{fromTitle}} ({{date}})\n{{content}}\n';
    expect(applyComposerTemplate(template, '$& {{date}}', 'Alt', context)).toBe(
      '# Neu aus Alt (2026)\n$& {{date}}\n',
    );
  });

  it('hängt den Inhalt ans Ende, wenn die Vorlage keinen Platz dafür hat', () => {
    expect(applyComposerTemplate('# {{title}}\n', 'Text', 'Alt', context)).toBe('# Neu\n\nText\n');
  });
});

describe('Abschnitte und Namen', () => {
  const text = '# Eins\na ^x\n## Unter\nb\n\n# Zwei\nc\n';

  it('findet den Abschnitt am Cursor samt Unterabschnitten', () => {
    const section = headingSectionAt(text, text.indexOf('a ^x'))!;
    expect(section.heading).toBe('Eins');
    expect(text.slice(section.from, section.to)).toBe('# Eins\na ^x\n## Unter\nb');
    expect(headingSectionAt('ohne', 2)).toBeNull();
  });

  it('weiß, welche Unterpfade mitwandern', () => {
    const moves = movesWithRange(extractMetadata(text), 0, text.indexOf('# Zwei'));
    expect(['#Eins', '#eins#Unter', '#^x', '#Zwei', '#^y'].map(moves)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('macht aus Text brauchbare Namen und lehnt andere ab', () => {
    expect(noteNameFromText('## Was: [[ist]] das?\nmehr')).toBe('Was ist das');
    expect(noteNameProblem('Ordner/Name')).toBeNull();
    expect(noteNameProblem('a#b')).toContain('#');
    expect(noteNameProblem('Ordner/CON')).toContain('„CON“ ist unter Windows');
    expect(noteNameProblem('../x')).toContain('.');
    expect(noteNameProblem(' ')).not.toBeNull();
  });

  it('liest die Einstellungen', () => {
    expect(noteComposerSettingsFromJson({ replacementText: 'quatsch', template: ' T ' })).toEqual({
      replacementText: 'link',
      template: 'T',
    });
  });
});
