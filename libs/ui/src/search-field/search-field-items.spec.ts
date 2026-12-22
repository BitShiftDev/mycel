import { MemoryVaultAdapter, Vault, type CommandDefinition } from '@mycel/api-v2';
import type { SearchHit } from '@mycel/core';
import {
  arrangeGroups,
  nameGroups,
  textGroups,
  type NameSources,
  type SearchFieldGroup,
  type SearchFieldItem,
} from './search-field-items';

const command = (id: string, name: string) => ({ id, name, run: () => {} }) as CommandDefinition;

const SOURCES: NameSources = {
  files: [
    { path: 'Uni/Statistik.md', mtime: 3, aliases: [] },
    { path: 'Uni/Skripte/Statistik 01.pdf', mtime: 2, aliases: [] },
    { path: 'Rezepte/Risotto.md', mtime: 1, aliases: ['Reis'] },
  ],
  folders: ['Rezepte', 'Uni', 'Uni/Skripte'],
  commands: [
    command('theme', 'Hell oder dunkel umschalten'),
    command('inbox', 'Eingang öffnen'),
    command('stats', 'Skript und Tabelle in Skizze umwandeln'),
  ],
  recentFiles: ['Rezepte/Risotto.md'],
  recentCommands: ['inbox'],
  suggestedCommands: ['theme', 'inbox', 'fehlt'],
};

function label(item: SearchFieldItem): string {
  switch (item.kind) {
    case 'file':
      return item.item.kind === 'create' ? `+ ${item.item.name}` : item.item.path;
    case 'folder':
      return `${item.path}/`;
    case 'command':
      return `> ${item.match.command.id}`;
    case 'text':
      return `${item.path}${item.page === null ? '' : `#${item.page}`}: ${item.text}`;
    case 'all-hits':
      return `alle ${item.count}`;
  }
}
const labels = (groups: readonly SearchFieldGroup[]) =>
  groups.map(({ title, items }) => [title, ...items.map(label)]);

describe('nameGroups', () => {
  it('zeigt ohne Eingabe zuletzt Geöffnetes und ein paar Befehle', () => {
    expect(labels(nameGroups(SOURCES, '', 'all'))).toEqual([
      ['Zuletzt', 'Rezepte/Risotto.md', 'Uni/Statistik.md', 'Uni/Skripte/Statistik 01.pdf'],
      ['Befehle', '> inbox', '> theme'],
    ]);
  });

  it('findet Dateien, Ordner und Befehle unter eigener Überschrift', () => {
    const groups = arrangeGroups(nameGroups(SOURCES, 'statistik', 'all'), []);
    expect(labels(groups)[0]).toEqual([
      'Dateien',
      'Uni/Statistik.md',
      'Uni/Skripte/Statistik 01.pdf',
    ]);
    expect(labels(nameGroups(SOURCES, 'skripte', 'all'))).toContainEqual([
      'Ordner',
      'Uni/Skripte/',
    ]);
    expect(labels(nameGroups(SOURCES, 'eingang', 'all'))).toContainEqual(['Befehle', '> inbox']);
  });

  it('schränkt mit dem Filter ein', () => {
    expect(labels(nameGroups(SOURCES, 'statistik', 'pdfs'))).toEqual([
      ['Im Namen', 'Uni/Skripte/Statistik 01.pdf'],
    ]);
    expect(labels(nameGroups(SOURCES, '', 'folders'))).toEqual([
      [null, 'Rezepte/', 'Uni/', 'Uni/Skripte/'],
    ]);
    expect(labels(nameGroups(SOURCES, '', 'commands'))[0]?.[1]).toBe('> inbox');
    expect(labels(nameGroups(SOURCES, 'reis', 'files'))[0]?.[1]).toBe('Rezepte/Risotto.md');
  });
});

describe('textGroups', () => {
  const excerpt = (text: string, word: string, page?: number) => ({
    offset: 100,
    text,
    matches: [...text.matchAll(new RegExp(word, 'gi'))].map(
      ({ index, 0: found }): [number, number] => [index, index + found.length],
    ),
    clippedStart: false,
    clippedEnd: false,
    ...(page === undefined ? {} : { page }),
  });

  it('trennt Notizen und PDFs und nennt bei PDFs jede Seite', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'Uni/Skript 7.pdf': '', 'Notiz.md': '' }));
    await vault.load();
    const long = `${'Vorrede '.repeat(12)}Hypervisor`;
    const hits: SearchHit[] = [
      {
        path: 'Notiz.md',
        matchCount: 2,
        excerpts: [excerpt(long, 'hypervisor'), excerpt('Hypervisor', 'hypervisor')],
      },
      {
        path: 'Uni/Skript 7.pdf',
        matchCount: 3,
        excerpts: [
          excerpt('Ein Hypervisor', 'hypervisor', 12),
          excerpt('Zwei Hypervisor, Typ Hypervisor', 'typ|hypervisor', 13),
        ],
      },
      { path: 'weg.md', matchCount: 1, excerpts: [excerpt('Hypervisor', 'hypervisor')] },
      // Nur im Namen gefunden: steht schon oben.
      { path: 'Notiz.md', matchCount: 0, excerpts: [] },
    ];
    const groups = textGroups(hits, 'all', (path) => vault.getFile(path));
    expect(labels(groups)).toEqual([
      ['In Notizen', 'Notiz.md: … Vorrede Vorrede Vorrede Vorrede Hypervisor'],
      [
        'In PDFs',
        'Uni/Skript 7.pdf#13: Zwei Hypervisor, Typ Hypervisor',
        'Uni/Skript 7.pdf#12: Ein Hypervisor',
      ],
      [null, 'alle 2'],
    ]);
    const [note] = groups[0]!.items;
    if (note?.kind !== 'text') throw new Error('Textstelle erwartet');
    // Der Ausschnitt ist gekürzt; Hervorhebung und Sprungziel treffen trotzdem das Wort.
    const [[from, to]] = note.matches as [[number, number]];
    expect(note.text.slice(from, to)).toBe('Hypervisor');
    expect(note.from).toBe(100 + long.indexOf('Hypervisor'));
    expect(textGroups(hits, 'notes', (path) => vault.getFile(path))).toHaveLength(2);
    expect(textGroups([], 'all', () => null)).toEqual([]);
  });

  it('lässt Zeichen für Überschriften und Listen weg', async () => {
    const vault = new Vault(new MemoryVaultAdapter({ 'Notiz.md': '' }));
    await vault.load();
    const itemOf = (text: string) => {
      const hits = [{ path: 'Notiz.md', matchCount: 1, excerpts: [excerpt(text, 'myzel')] }];
      const item = textGroups(hits, 'all', (path) => vault.getFile(path))[0]?.items[0];
      return item?.kind === 'text' ? [item.text, item.matches[0]] : null;
    };
    expect(itemOf('## Das Myzel')).toEqual(['Das Myzel', [4, 9]]);
    expect(itemOf('- [ ] Myzel zeichnen')).toEqual(['Myzel zeichnen', [0, 5]]);
    expect(itemOf('Das Myzel')).toEqual(['Das Myzel', [4, 9]]);
  });

  it('stellt unscharfe Namen hinter die Textstellen, „neu anlegen“ ans Ende', () => {
    const group = (title: string, isVague = false): SearchFieldGroup => ({
      title,
      items: [{ kind: 'all-hits', count: 1 }],
      isVague,
    });
    const create: SearchFieldGroup = {
      title: null,
      items: [{ kind: 'file', item: { kind: 'create', name: 'x' } as never }],
    };
    const arranged = arrangeGroups(
      [group('Dateien', true), create, group('Ordner')],
      [group('In PDFs')],
    );
    expect(arranged.map(({ title }) => title)).toEqual(['Ordner', 'In PDFs', 'Dateien', null]);
  });
});
