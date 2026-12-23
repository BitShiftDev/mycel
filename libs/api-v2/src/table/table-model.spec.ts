import { describe, expect, it } from 'vitest';
import {
  clearCells,
  deleteColumns,
  deleteRows,
  duplicateColumns,
  duplicateRows,
  emptyTable,
  insertColumn,
  insertRow,
  moveColumn,
  moveColumnsTo,
  moveRow,
  moveRowsTo,
  parseCellDate,
  parseCellNumber,
  parseTable,
  pasteCells,
  pickCells,
  serializeTable,
  setAlign,
  setCell,
  sortByColumn,
  splitTableRow,
  toCellText,
  toInputText,
  toTabSeparated,
  type ColumnOrder,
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

  it('füllt zu kurze Zeilen auf und behält Text rechts der letzten Spalte', () => {
    const parsed = parseTable('| a | b |\n| - | -: |\n| 1 |\n| [[Ziel|Alias]] | 3 | |');
    expect(parsed).toEqual({
      cells: [
        ['a', 'b', ''],
        ['1', '', ''],
        ['[[Ziel', 'Alias]]', '3'],
      ],
      align: [null, 'right', null],
    });
  });

  it('macht aus leeren Zellen rechts der letzten Spalte keine neue', () => {
    expect(parseTable('| a |\n| - |\n| 1 | | |')?.cells).toEqual([['a'], ['1']]);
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
  it('maskiert Striche und schreibt Zeilenumbrüche als <br>', () => {
    expect(toCellText('a | b')).toBe('a \\| b');
    expect(toCellText('a \\| b')).toBe('a \\| b');
    expect(toCellText('a\\\\| b')).toBe('a\\\\\\| b');
    expect(toCellText(' a \n b ')).toBe('a<br>b');
    expect(toCellText('a\n')).toBe('a<br>');
  });

  it('zeigt <br> im Eingabefeld als Umbruch und schreibt es unverändert zurück', () => {
    expect(toInputText('a<br>b<br/>c<BR />')).toBe('a\nb\nc\n');
    expect(toCellText(toInputText('a<br>`b\\|c`<br>'))).toBe('a<br>`b\\|c`<br>');
  });
});

describe('Blöcke von Zellen', () => {
  const grid = parseTable(
    '| a | b | c |\n| :- | - | -: |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n| 7 | 8 | 9 |',
  )!;
  const rows = (table: TableModel) => table.cells.map((row) => row.join(''));

  it('zieht Zeilen gemeinsam in eine Lücke, nie über die Kopfzeile', () => {
    expect(rows(moveRowsTo(grid, [1], 3))).toEqual(['abc', '456', '123', '789']);
    expect(rows(moveRowsTo(grid, [1, 3], 3))).toEqual(['abc', '456', '123', '789']);
    expect(rows(moveRowsTo(grid, [3], 0))).toEqual(['abc', '789', '123', '456']);
    // Direkt davor und dahinter bleibt alles, wie es ist.
    expect(moveRowsTo(grid, [2], 2)).toEqual(grid);
    expect(moveRowsTo(grid, [2], 3)).toEqual(grid);
  });

  it('zieht Spalten samt Ausrichtung', () => {
    const moved = moveColumnsTo(grid, [0, 1], 3);
    expect(rows(moved)).toEqual(['cab', '312', '645', '978']);
    expect(moved.align).toEqual(['right', 'left', null]);
  });

  it('greift Zellen heraus, die erste Zeile wird Kopfzeile', () => {
    const picked = pickCells(grid, [1, 3], [1, 2]);
    expect(rows(picked)).toEqual(['23', '89']);
    expect(picked.align).toEqual([null, 'right']);
  });

  it('fügt einen Block ein und erweitert die Tabelle nur, wo er übersteht', () => {
    expect(rows(pasteCells(grid, 1, 0, [['x', 'y'], ['z']]))).toEqual(['abc', 'xy3', 'z56', '789']);
    const wider = pasteCells(grid, 3, 2, [
      ['x', 'y'],
      ['z', ''],
    ]);
    expect(wider.cells).toEqual([
      ['a', 'b', 'c', ''],
      ['1', '2', '3', ''],
      ['4', '5', '6', ''],
      ['7', '8', 'x', 'y'],
      ['', '', 'z', ''],
    ]);
    expect(wider.align).toEqual(['left', null, 'right', null]);
  });
});

describe('Duplizieren und Leeren', () => {
  const rows = parseTable('| a | b |\n| - | -: |\n| 1 | x |\n| 2 | y |\n| 3 | z |')!;

  it('setzt kopierte Zeilen als Block hinter die letzte, nie die Kopfzeile', () => {
    expect(duplicateRows(rows, [1]).cells.map((row) => row[0])).toEqual(['a', '1', '1', '2', '3']);
    expect(duplicateRows(rows, [2, 1]).cells.map((row) => row[0])).toEqual([
      'a',
      '1',
      '2',
      '1',
      '2',
      '3',
    ]);
    expect(duplicateRows(rows, [0, 9])).toBe(rows);
  });

  it('kopiert Spalten samt Ausrichtung', () => {
    const wider = duplicateColumns(model(), [1]);
    expect(wider.cells[1]).toEqual(['Ada', '36', '36', 'London']);
    expect(wider.align).toEqual(['left', 'right', 'right', 'center']);
    expect(duplicateColumns(model(), [0, 2]).cells[0]).toEqual([
      'Name',
      'Alter',
      'Ort',
      'Name',
      'Ort',
    ]);
    expect(duplicateColumns(rows, [5])).toBe(rows);
  });

  it('leert nur die gemeinten Zellen', () => {
    expect(clearCells(rows, (row) => row === 2).cells).toEqual([
      ['a', 'b'],
      ['1', 'x'],
      ['', ''],
      ['3', 'z'],
    ]);
  });
});

describe('parseCellNumber', () => {
  it('liest deutsche und englische Schreibweisen, Vorzeichen, Währung und Prozent', () => {
    expect(parseCellNumber('1,7', ',')).toBe(1.7);
    expect(parseCellNumber('1.7', ',')).toBe(1.7);
    expect(parseCellNumber('1.234,5 €', ',')).toBe(1234.5);
    expect(parseCellNumber('$1,234.50', ',')).toBe(1234.5);
    expect(parseCellNumber('1.234.567', '.')).toBe(1234567);
    expect(parseCellNumber('−3 %', ',')).toBe(-3);
    expect(parseCellNumber('10 000', ',')).toBe(10000);
    expect(parseCellNumber('0.125', ',')).toBe(0.125);
  });

  it('entscheidet nur bei einer einzelnen Dreiergruppe nach der Sprache', () => {
    expect(parseCellNumber('1.200', ',')).toBe(1200);
    expect(parseCellNumber('1.200', '.')).toBe(1.2);
    expect(parseCellNumber('1,200', '.')).toBe(1200);
    expect(parseCellNumber('1,200', ',')).toBe(1.2);
  });

  it('hält Daten, Versionen und Text nicht für Zahlen', () => {
    for (const text of ['12.03.2026', '1.2.3', '3 Äpfel', 'A1', '', '-', '1.', '1..2']) {
      expect(parseCellNumber(text, ','), text).toBeNull();
    }
  });
});

describe('parseCellDate', () => {
  const day = (text: string, monthFirst = false) => {
    const time = parseCellDate(text, monthFirst);
    return time === null ? null : new Date(time).toISOString().slice(0, 16);
  };

  it('liest deutsche und englische Schreibweisen', () => {
    const written = [
      '2026-03-12',
      '12.03.2026',
      '12. 3. 2026',
      '12.03.26',
      '12. März 2026',
      'Do., 12.03.2026',
      'Donnerstag, 12. Mrz. 2026',
      '12 March 2026',
      'Thu, Mar 12, 2026',
      'March 12th 2026',
      '12.03.2026 (Abgabe)',
    ];
    expect(written.map((text) => day(text))).toEqual(written.map(() => '2026-03-12T00:00'));
    expect(day('12.03.2026, 9:30 Uhr')).toBe('2026-03-12T09:30');
    expect(day('2026-03-12T18:05')).toBe('2026-03-12T18:05');
    expect(day('03/12/2026')).toBe('2026-12-03T00:00');
    expect(day('03/12/26', true)).toBe('2026-03-12T00:00');
  });

  it('lehnt unmögliche Tage, Nummern und Text ab', () => {
    for (const text of [
      '31.02.2027',
      '2026-13-01',
      '1.2.10',
      '10.0.12.2026',
      'Wort 12, 2026',
      '',
    ]) {
      expect(day(text)).toBeNull();
    }
  });
});

describe('sortByColumn', () => {
  const order: ColumnOrder = {
    descending: false,
    decimal: ',',
    compare: new Intl.Collator('de', { numeric: true, sensitivity: 'base' }).compare,
  };
  const column = (values: readonly string[]): TableModel => ({
    cells: [['Kopf', '#'], ...values.map((value, index) => [value, String(index)])],
    align: [null, null],
  });
  const sorted = (values: readonly string[], options: Partial<ColumnOrder> = {}) =>
    sortByColumn(column(values), 0, { ...order, ...options })
      .cells.slice(1)
      .map((row) => row[0]);

  it('ordnet Texte nach der Sprache und lässt die Kopfzeile oben', () => {
    expect(sorted(['Zebra', 'Ähre', 'birne', 'Apfel'])).toEqual([
      'Ähre',
      'Apfel',
      'birne',
      'Zebra',
    ]);
    expect(sortByColumn(column(['a']), 0, order).cells[0]).toEqual(['Kopf', '#']);
  });

  it('ordnet Zahlen nach ihrem Wert, vor den Texten', () => {
    expect(sorted(['1,3', '10', 'offen', '1,25', '-2'])).toEqual([
      '-2',
      '1,25',
      '1,3',
      '10',
      'offen',
    ]);
    expect(sorted(['Termin 10', 'Termin 9'])).toEqual(['Termin 9', 'Termin 10']);
  });

  it('ordnet Datumsangaben nach dem Tag, zwischen Zahlen und Texten', () => {
    expect(sorted(['05.01.2027', 'offen', '12.03.2026', '7', 'Mo., 2. Feb. 2026'])).toEqual([
      '7',
      'Mo., 2. Feb. 2026',
      '12.03.2026',
      '05.01.2027',
      'offen',
    ]);
  });

  it('erkennt an der Spalte, ob der Monat vorn steht', () => {
    const [march, december] = ['03/12/2026', '12/01/2026'];
    expect(sorted([december, march], { monthFirst: true })).toEqual([march, december]);
    expect(sorted([march, december])).toEqual([december, march]);
    expect(sorted([december, '03/25/2026', march])).toEqual([march, '03/25/2026', december]);
    expect(sorted([march, '25/01/2026', december], { monthFirst: true })).toEqual([
      december,
      '25/01/2026',
      march,
    ]);
  });

  it('lässt leere Zellen in beiden Richtungen am Ende', () => {
    expect(sorted(['', 'b', 'a'])).toEqual(['a', 'b', '']);
    expect(sorted(['', 'a', 'b'], { descending: true })).toEqual(['b', 'a', '']);
  });

  it('behält bei Gleichstand die Reihenfolge, auch absteigend', () => {
    const table = sortByColumn(column(['x', 'y', 'X', 'y']), 0, { ...order, descending: true });
    expect(table.cells.slice(1).map((row) => row[1])).toEqual(['1', '3', '0', '2']);
  });

  it('vergleicht den sichtbaren Text und verschiebt ganze Zeilen', () => {
    const textOf = (cell: string) => cell.replaceAll('*', '');
    expect(sorted(['**Zeta**', 'Alpha'], { textOf })).toEqual(['Alpha', '**Zeta**']);
    expect(sortByColumn(column(['b', 'a']), 0, order).cells[1]).toEqual(['a', '1']);
  });
});

describe('toTabSeparated', () => {
  it('trennt Spalten mit Tabulatoren und hält Umbrüche aus den Zellen', () => {
    expect(toTabSeparated(model())).toBe('Name\tAlter\tOrt\nAda\t36\tLondon');
    expect(toTabSeparated({ cells: [['a\tb', 'c']], align: [null, null] })).toBe('a b\tc');
  });
});
