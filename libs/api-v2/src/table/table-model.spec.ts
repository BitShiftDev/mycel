import { describe, expect, it } from 'vitest';
import {
  deleteColumns,
  deleteRows,
  emptyTable,
  insertColumn,
  insertRow,
  moveColumn,
  moveRow,
  parseTable,
  serializeTable,
  setAlign,
  setCell,
  splitTableRow,
  toCellText,
  type TableModel,
} from './table-model';

const SOURCE = ['| Name | Alter | Ort |', '| :--- | ---: | :-: |', '| Ada | 36 | London |'].join(
  '\n',
);

function model(): TableModel {
  const parsed = parseTable(SOURCE);
  if (!parsed) throw new Error('Tabelle nicht lesbar');
  return parsed;
}

describe('splitTableRow', () => {
  it('teilt an unmaskierten Strichen und kennt optionale Randstriche', () => {
    expect(splitTableRow('| a | b |')).toEqual(['a', 'b']);
    expect(splitTableRow('a | b')).toEqual(['a', 'b']);
    expect(splitTableRow('| a \\| b | c |')).toEqual(['a \\| b', 'c']);
    expect(splitTableRow('| a | |')).toEqual(['a', '']);
  });
});

describe('parseTable und serializeTable', () => {
  it('liest Zellen und Ausrichtung', () => {
    expect(model()).toEqual({
      cells: [
        ['Name', 'Alter', 'Ort'],
        ['Ada', '36', 'London'],
      ],
      align: ['left', 'right', 'center'],
    });
  });

  it('füllt zu kurze Zeilen auf und kürzt zu lange', () => {
    const parsed = parseTable('| a | b |\n| - | - |\n| 1 |\n| 1 | 2 | 3 |');
    expect(parsed?.cells).toEqual([
      ['a', 'b'],
      ['1', ''],
      ['1', '2'],
    ]);
  });

  it('lehnt Text ohne Trennzeile ab', () => {
    expect(parseTable('| a | b |\n| c | d |')).toBeNull();
    expect(parseTable('| a | b |')).toBeNull();
  });

  it('schreibt Spalten gleich breit und liest das Ergebnis wieder ein', () => {
    const text = serializeTable(model());
    expect(text).toBe(
      ['| Name | Alter | Ort    |', '| :--- | ----: | :----: |', '| Ada  | 36    | London |'].join(
        '\n',
      ),
    );
    expect(parseTable(text)).toEqual(model());
  });

  it('schreibt leere Zellen als Leerraum', () => {
    expect(serializeTable(emptyTable(2, 1))).toBe(
      ['|     |     |', '| --- | --- |', '|     |     |'].join('\n'),
    );
  });
});

describe('Änderungen', () => {
  it('fügt Zeilen und Spalten ein, ohne die Kopfzeile zu verschieben', () => {
    expect(insertRow(model(), 1).cells).toEqual([
      ['Name', 'Alter', 'Ort'],
      ['', '', ''],
      ['Ada', '36', 'London'],
    ]);
    expect(insertRow(model(), 0).cells[1]).toEqual(['', '', '']);
    expect(insertRow(model(), 9).cells).toHaveLength(3);
    const wider = insertColumn(model(), 1);
    expect(wider.cells[0]).toEqual(['Name', '', 'Alter', 'Ort']);
    expect(wider.align).toEqual(['left', null, 'right', 'center']);
    expect(insertColumn(model(), 9).align).toHaveLength(4);
  });

  it('löscht Zeilen, aber nie die Kopfzeile', () => {
    const three = insertRow(insertRow(model(), 1), 1);
    expect(deleteRows(three, [0, 1, 2]).cells).toEqual([
      ['Name', 'Alter', 'Ort'],
      ['Ada', '36', 'London'],
    ]);
  });

  it('löscht Spalten und meldet, wenn keine übrig bliebe', () => {
    expect(deleteColumns(model(), [1])).toEqual({
      cells: [
        ['Name', 'Ort'],
        ['Ada', 'London'],
      ],
      align: ['left', 'center'],
    });
    expect(deleteColumns(model(), [0, 1, 2])).toBeNull();
  });

  it('verschiebt Zeilen und Spalten samt Ausrichtung', () => {
    const moved = moveColumn(model(), 0, 2);
    expect(moved.cells[0]).toEqual(['Alter', 'Ort', 'Name']);
    expect(moved.align).toEqual(['right', 'center', 'left']);
    const rows = insertRow(model(), 2);
    expect(moveRow(rows, 2, 1).cells[2]).toEqual(['Ada', '36', 'London']);
    expect(moveRow(rows, 0, 1)).toBe(rows);
  });

  it('setzt Ausrichtung und Zellen', () => {
    expect(setAlign(model(), [0, 2], null).align).toEqual([null, 'right', null]);
    expect(setCell(model(), 1, 1, '37').cells[1]).toEqual(['Ada', '37', 'London']);
    const same = model();
    expect(setCell(same, 5, 0, 'x')).toBe(same);
  });
});

describe('toCellText', () => {
  it('maskiert Striche und macht aus Zeilenumbrüchen Leerzeichen', () => {
    expect(toCellText('a | b')).toBe('a \\| b');
    expect(toCellText('a \\| b')).toBe('a \\| b');
    expect(toCellText('a\\\\| b')).toBe('a\\\\\\| b');
    expect(toCellText(' a\nb ')).toBe('a b');
  });
});
