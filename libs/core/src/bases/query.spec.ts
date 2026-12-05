import { beforeAll, describe, expect, it } from 'vitest';
import { BaseFormatError, parseBaseDefinition, propertyLabel } from './base-file';
import { BaseQueryError } from './query';
import { note, setupBases } from './testing/fixture';
import { BasesError } from './values';

let bases: Awaited<ReturnType<typeof setupBases>>;

beforeAll(async () => {
  bases = await setupBases({
    'a.md': note({ price: 10, status: 'offen', done: false, due: '2026-12-01' }),
    'b.md': note({ price: 30, status: 'fertig', done: true, due: '2026-12-11' }),
    'c.md': note({ price: 20, status: 'offen' }),
    'ohne.md': note({}),
    'Ordner/bild.png': '{}',
  });
});

const notes = 'file.ext == "md"';

describe('runBaseQuery', () => {
  it('zeigt ohne Filter alle Dateien, nach Namen sortiert', () => {
    const result = bases.run(null);
    expect(bases.names(result)).toEqual(['a', 'b', 'bild', 'c', 'ohne']);
    expect(result.columns).toEqual(['file.name']);
  });

  it('verknüpft Filter der Base und der Ansicht mit und, oder und nicht', () => {
    const result = bases.run({
      filters: { or: ['price > 15', { and: [notes, { not: ['price', 'status'] }] }] },
      views: [{ type: 'table', name: 'T', filters: 'status != "fertig"' }],
    });
    expect(bases.names(result)).toEqual(['c', 'ohne']);
  });

  it('sortiert, stellt fehlende Werte ans Ende und begrenzt danach', () => {
    const view = { type: 'table', name: 'T', sort: [{ property: 'price', direction: 'DESC' }] };
    const all = bases.run({ filters: notes, views: [view] });
    expect(bases.names(all)).toEqual(['b', 'c', 'a', 'ohne']);
    const limited = bases.run({ filters: notes, views: [{ ...view, limit: 2 }] });
    expect(bases.names(limited)).toEqual(['b', 'c']);
    expect(limited.total).toBe(4);
  });

  it('rechnet Formeln, auch aufeinander aufbauend', () => {
    const result = bases.run({
      filters: 'price',
      formulas: { double: 'price * 2', more: 'formula.double + 1' },
      views: [{ type: 'table', name: 'T', sort: [{ property: 'formula.more' }] }],
    });
    expect(result.rows.map((row) => row.value('formula.more'))).toEqual([21, 41, 61]);
  });

  it('meldet Formeln im Kreis und unbekannte Formeln als Fehlerwert', () => {
    const result = bases.run({
      filters: notes,
      formulas: { a: 'formula.b', b: 'formula.a', c: 'formula.fehlt' },
    });
    const [row] = result.rows;
    expect((row!.value('formula.a') as BasesError).message).toContain('im Kreis');
    expect((row!.value('formula.c') as BasesError).message).toContain('„fehlt“');
  });

  it('gruppiert nach einer Eigenschaft, Zeilen ohne Wert zuletzt', () => {
    const result = bases.run({
      filters: notes,
      views: [
        {
          type: 'table',
          name: 'T',
          groupBy: { property: 'status', direction: 'DESC' },
          summaries: { price: 'Sum' },
        },
      ],
    });
    expect(result.groups!.map((group) => [group.key, group.rows.length])).toEqual([
      ['offen', 2],
      ['fertig', 1],
      [null, 1],
    ]);
    expect(result.groups![0]!.summaries.get('note.price')!.value).toBe(30);
    expect(result.summaries.get('note.price')!.value).toBe(60);
  });

  it('zeigt mit groupOrder nur die genannten Gruppen in dieser Reihenfolge', () => {
    const result = bases.run({
      filters: notes,
      views: [{ type: 'table', name: 'T', groupBy: 'status', groupOrder: [null, 'Fertig', 'neu'] }],
    });
    expect(result.groups!.map((group) => [group.key, group.rows.length])).toEqual([
      [null, 1],
      ['fertig', 1],
      ['neu', 0],
    ]);
  });

  it.each([
    ['price', 'Average', '20'],
    ['price', 'Min', '10'],
    ['price', 'Max', '30'],
    ['price', 'Median', '20'],
    ['price', 'Range', '20'],
    ['price', 'Stddev', '8.16496580928'],
    ['due', 'Earliest', '2026-12-01'],
    ['due', 'Latest', '2026-12-11'],
    ['due', 'Range', '10 Tage'],
    ['done', 'Checked', '1'],
    ['done', 'Unchecked', '1'],
    ['status', 'Empty', '1'],
    ['status', 'Filled', '3'],
    ['status', 'Unique', '2'],
  ])('fasst %s mit %s zusammen', async (property, summary, expected) => {
    const result = bases.run({
      filters: notes,
      views: [{ type: 'table', name: 'T', summaries: { [property]: summary } }],
    });
    const { value } = result.summaries.get(`note.${property}`)!;
    const { valueToText } = await import('./values');
    expect(valueToText(value, bases.env)).toBe(expected);
  });

  it('rechnet eigene Zusammenfassungen über `values`', () => {
    const result = bases.run({
      filters: notes,
      summaries: { runden: 'values.mean().round(1)' },
      views: [{ type: 'table', name: 'T', summaries: { price: 'runden', due: 'fehlt' } }],
    });
    expect(result.summaries.get('note.price')!.value).toBe(20);
    expect(result.summaries.get('note.due')!.value).toBeInstanceOf(BasesError);
  });

  it('wirft bei unlesbaren Filtern, statt alles zu zeigen', () => {
    expect(() => bases.run({ filters: 'price >' })).toThrow(BaseQueryError);
  });

  it('sagt, wie viele Dateien an einem Filter gescheitert sind', () => {
    const result = bases.run({ filters: 'file.ext.kaputt()' });
    expect(result.rows).toEqual([]);
    expect(result.problems).toEqual([expect.stringContaining('scheiterte bei 5 Dateien')]);
  });
});

describe('parseBaseDefinition', () => {
  it('ergänzt für eine leere Datei eine Tabelle', () => {
    const base = parseBaseDefinition(null);
    expect(base.implicitView).toBe(true);
    expect(base.views[0]).toMatchObject({ type: 'table', name: 'Tabelle' });
  });

  it('vereinheitlicht IDs und liest Anzeigenamen mit und ohne Vorsatz', () => {
    const base = parseBaseDefinition({
      properties: { status: { displayName: 'Stand' }, 'file.ext': { displayName: 'Art' } },
      views: [
        { type: 'table', name: 'T', order: ['file.name', 'status'], summaries: { age: 'Sum' } },
      ],
    });
    expect(base.views[0]!.order).toEqual(['file.name', 'note.status']);
    expect([...base.views[0]!.summaries]).toEqual([['note.age', 'Sum']]);
    expect(propertyLabel(base, 'note.status')).toBe('Stand');
    expect(propertyLabel(base, 'file.ext')).toBe('Art');
    expect(propertyLabel(base, 'file.mtime')).toBe('Geändert');
  });

  it.each([
    [['liste']],
    [{ views: 'x' }],
    [{ filters: { and: [], or: [] } }],
    [{ formulas: { a: { b: 1 } } }],
  ])('lehnt %j mit Klartext ab', (data) => {
    expect(() => parseBaseDefinition(data)).toThrow(BaseFormatError);
  });
});
