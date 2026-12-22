import { VaultFile, type SearchHit } from '@mycel/core';
import { excerptParts, searchResultItems } from './search-results';

function file(path: string, mtime: number, ctime = mtime): VaultFile {
  return {
    path,
    name: path.replace(/^.*\//, ''),
    basename: path.replace(/^.*\//, '').replace(/\.\w+$/, ''),
    extension: path.replace(/^.*\./, ''),
    stat: { mtime, ctime },
  } as unknown as VaultFile;
}

describe('excerptParts', () => {
  it('hebt Treffer hervor und markiert gekürzte Enden', () => {
    expect(
      excerptParts({
        offset: 10,
        text: 'ein Ziel und noch ein Ziel',
        matches: [
          [4, 8],
          [22, 26],
        ],
        clippedStart: true,
        clippedEnd: false,
      }),
    ).toEqual([
      { text: '…', match: false },
      { text: 'ein ', match: false },
      { text: 'Ziel', match: true },
      { text: ' und noch ein ', match: false },
      { text: 'Ziel', match: true },
    ]);
  });
});

describe('searchResultItems', () => {
  const files = new Map(
    [file('b/Zebra.md', 3, 1), file('Apfel.md', 1, 3), file('a/Mango.md', 2, 2)].map((f) => [
      f.path,
      f,
    ]),
  );
  const hits: SearchHit[] = [
    { path: 'b/Zebra.md', matchCount: 0, excerpts: [] },
    {
      path: 'Apfel.md',
      matchCount: 5,
      excerpts: [
        { offset: 100, text: 'x Ziel', matches: [[2, 6]], clippedStart: false, clippedEnd: false },
      ],
    },
    { path: 'a/Mango.md', matchCount: 1, excerpts: [] },
    { path: 'gelöscht.md', matchCount: 1, excerpts: [] },
  ];
  const getFile = (path: string) => files.get(path) ?? null;

  it('sortiert nach Name, Änderung oder Erstellung und lässt Fehlendes weg', () => {
    const names = (order: Parameters<typeof searchResultItems>[2]) =>
      searchResultItems(hits, getFile, order).map((item) => item.name);
    expect(names('name-asc')).toEqual(['Apfel', 'Mango', 'Zebra']);
    expect(names('name-desc')).toEqual(['Zebra', 'Mango', 'Apfel']);
    expect(names('mtime-desc')).toEqual(['Zebra', 'Mango', 'Apfel']);
    expect(names('mtime-asc')).toEqual(['Apfel', 'Mango', 'Zebra']);
    expect(names('ctime-desc')).toEqual(['Apfel', 'Mango', 'Zebra']);
    expect(names('ctime-asc')).toEqual(['Zebra', 'Mango', 'Apfel']);
  });

  it('rechnet Ordner, Sprungziel und nicht gezeigte Treffer aus', () => {
    const [apfel, mango] = searchResultItems(hits, getFile, 'name-asc');
    expect(apfel).toMatchObject({ folder: '', matchCount: 5, hiddenMatches: 4 });
    expect(apfel?.excerpts[0]).toMatchObject({ from: 102, to: 106 });
    expect(mango?.folder).toBe('a');
  });

  it('nennt bei einem PDF die Endung und die Seite', () => {
    const excerpt = {
      offset: 40,
      text: 'Ziel',
      matches: [[0, 4]] as const,
      clippedStart: false,
      clippedEnd: false,
      page: 3,
    };
    const [item] = searchResultItems(
      [{ path: 'Skript.pdf', matchCount: 1, excerpts: [excerpt] }],
      () => file('Skript.pdf', 1),
      'name-asc',
    );
    expect(item?.name).toBe('Skript.pdf');
    expect(item?.excerpts[0]?.page).toBe(3);
  });
});
