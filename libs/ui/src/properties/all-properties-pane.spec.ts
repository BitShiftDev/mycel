import { describe, expect, it } from 'vitest';
import { sortProperties } from './all-properties-pane';

describe('sortProperties', () => {
  const infos = [
    { name: 'status', type: 'text', count: 2 },
    { name: 'Frist', type: 'date', count: 5 },
    { name: 'seiten', type: 'number', count: 2 },
  ];

  it('sortiert nach Namen ohne Rücksicht auf Großschreibung', () => {
    expect(sortProperties(infos, 'name').map((item) => item.name)).toEqual([
      'Frist',
      'seiten',
      'status',
    ]);
  });

  it('sortiert nach Häufigkeit, bei Gleichstand nach Namen', () => {
    const items = sortProperties(infos, 'count');
    expect(items.map((item) => item.name)).toEqual(['Frist', 'seiten', 'status']);
    expect(items[0]).toMatchObject({ icon: 'calendar', typeName: 'Datum', key: 'frist' });
  });
});
