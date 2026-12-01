import {
  newNotePath,
  rankSwitcherItems,
  type SwitcherFile,
  type SwitcherItem,
} from './switcher-ranking';

const pathOf = (item: SwitcherItem) => (item.kind === 'create' ? 'neu' : item.path);

const files: SwitcherFile[] = [
  { path: 'Projekte/Mycel.md', mtime: 3, aliases: ['Pilzgeflecht'] },
  { path: 'Mycel Ideen.md', mtime: 1, aliases: [] },
  { path: 'Mythen/cel.md', mtime: 2, aliases: [] },
  { path: 'Bilder/Mycel.png', mtime: 4, aliases: [] },
];

describe('rankSwitcherItems', () => {
  it('zeigt ohne Anfrage zuerst die zuletzt geöffneten, dann die neuesten Dateien', () => {
    const items = rankSwitcherItems(files, ' ', ['Mythen/cel.md', 'gelöscht.md']);
    expect(items.map(pathOf)).toEqual([
      'Mythen/cel.md',
      'Bilder/Mycel.png',
      'Projekte/Mycel.md',
      'Mycel Ideen.md',
    ]);
    expect(items[0]).toMatchObject({ kind: 'file', folder: 'Mythen', title: 'cel' });
  });

  it('bevorzugt Treffer im Dateinamen und versetzt sie in den Pfad', () => {
    const items = rankSwitcherItems(files, 'mycel', []);
    const paths = items.map(pathOf);
    // "Mythen/cel" trifft nur über den Ordner und steht deshalb hinter den Namenstreffern.
    expect(paths.indexOf('Mythen/cel.md')).toBeGreaterThan(paths.indexOf('Mycel Ideen.md'));
    expect(items.find((item) => pathOf(item) === 'Projekte/Mycel.md')?.match.matches).toEqual([
      [9, 14],
    ]);
  });

  it('findet Aliasse und bietet Anlegen an, wenn kein Name genau passt', () => {
    const items = rankSwitcherItems(files, 'pilzgef', []);
    expect(items.map((item) => item.kind)).toEqual(['alias', 'create']);
    expect(items[0]).toMatchObject({ path: 'Projekte/Mycel.md', alias: 'Pilzgeflecht' });
    expect(items[1]).toMatchObject({ kind: 'create', name: 'pilzgef' });
  });

  it('bietet kein Anlegen an, wenn Name oder Pfad genau passen', () => {
    expect(rankSwitcherItems(files, 'mycel ideen', []).at(-1)?.kind).toBe('file');
    expect(rankSwitcherItems(files, 'Projekte/Mycel', []).at(-1)?.kind).toBe('file');
  });
});

describe('newNotePath', () => {
  it('hängt .md an und bereinigt Schrägstriche', () => {
    expect(newNotePath(' /Ordner//Neue Notiz/ ')).toBe('Ordner/Neue Notiz.md');
    expect(newNotePath('Version 1.2')).toBe('Version 1.2.md');
    expect(newNotePath('fertig.MD')).toBe('fertig.MD');
  });
});
