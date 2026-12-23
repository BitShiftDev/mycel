// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { clipboardMarkdown, parseClipboardTable } from './table-clipboard';

function parse(types: Record<string, string>): string[][] | null {
  return parseClipboardTable({ getData: (type) => types[type] ?? '' }, document);
}
const html = (source: string, text = '') => parse({ 'text/html': source, 'text/plain': text });
const tabs = (text: string) => parse({ 'text/plain': text });

describe('parseClipboardTable: Text mit Tabulatoren', () => {
  it('liest Zeilen und Spalten, auch mit Windows-Umbrüchen am Ende', () => {
    expect(tabs('a\tb\r\n1\t\r\n')).toEqual([
      ['a', 'b'],
      ['1', ''],
    ]);
  });

  it('liest Zellen in Anführungszeichen mit Umbruch, Tabulator und Anführungszeichen', () => {
    expect(tabs('"a\nb"\t"c\td"\n"sagt ""ja"""\tx')).toEqual([
      ['a<br>b', 'c\td'],
      ['sagt "ja"', 'x'],
    ]);
    expect(tabs('"Zitat"\t"offen\tx')).toEqual([['"Zitat"', '"offen', 'x']]);
  });

  it('maskiert senkrechte Striche', () => {
    expect(tabs('a|b\tc')).toEqual([['a\\|b', 'c']]);
  });

  it('hält Text ohne Tabulator nicht für eine Tabelle', () => {
    expect(tabs('eine Zeile\nund noch eine')).toBeNull();
    expect(tabs('')).toBeNull();
    expect(tabs('\t\t\n\t\t')).toBeNull();
  });
});

describe('parseClipboardTable: HTML', () => {
  it('liest die Tabelle aus Excel samt Umbruch in der Zelle, nicht den im HTML', () => {
    const excel = `<html><head><style>td {color: black}</style></head><body>
      <!--StartFragment--><table><col width=64>
      <tr><td>Führungs-\n  system</td><td>1.234,50&nbsp;€</td></tr>
      <tr><td>oben<br>\n  unten</td><td></td></tr>
      </table><!--EndFragment--></body></html>`;
    expect(html(excel, 'falsch\tfalsch')).toEqual([
      ['Führungs- system', '1.234,50 €'],
      ['oben<br>unten', ''],
    ]);
  });

  it('liest Sheets und Absätze aus Word', () => {
    expect(
      html(
        '<google-sheets-html-origin><style></style><table><tbody><tr><td><p>a</p><p>b <b>c</b></p></td><td>d</td></tr></tbody></table></google-sheets-html-origin>',
      ),
    ).toEqual([['a<br>b c', 'd']]);
  });

  it('lässt Titel, Skripte und Stile weg und behält nur Text', () => {
    expect(
      html(
        '<html><head><title>Mappe1</title></head><body><script>x</script><table><tr><td>a<style>td {}</style><script>y</script></td><td><img src="x" onerror="alert(1)">b</td></tr></table></body></html>',
      ),
    ).toEqual([['a', 'b']]);
  });

  it('füllt verbundene Zellen mit leeren auf', () => {
    expect(
      html(
        '<table><tr><td colspan="2">a</td><td rowspan="2">b</td></tr><tr><td>1</td><td>2</td></tr></table>',
      ),
    ).toEqual([
      ['a', '', 'b'],
      ['1', '2', ''],
    ]);
  });

  it('lässt leere Zeilen und Spalten am Ende weg', () => {
    const empty = '<tr><td></td><td></td><td></td></tr>';
    expect(html(`<table><tr><td>a</td><td>b</td><td></td></tr>${empty}${empty}</table>`)).toEqual([
      ['a', 'b'],
    ]);
  });

  it('nimmt eine Webseite mit Text um die Tabelle nicht auseinander', () => {
    expect(html('<p>Davor</p><table><tr><td>a</td><td>b</td></tr></table>')).toBeNull();
    expect(html('<table><tr><td>a</td></tr></table><table><tr><td>b</td></tr></table>')).toBeNull();
  });
});

describe('parseClipboardTable: aus Mycel', () => {
  it('nimmt das Markdown und behält Links, Striche und leere Zellen', () => {
    const markdown = '| [[A\\|b]] | |\n| --- | --- |\n| **x** | |';
    expect(parse({ 'text/markdown': markdown, 'text/plain': 'b\t\nx\t' })).toEqual([
      ['[[A\\|b]]', ''],
      ['**x**', ''],
    ]);
  });

  it('hält anderes Markdown nicht für eine Tabelle', () => {
    const data = (text: string) => ({ getData: () => text });
    expect(clipboardMarkdown(data('# Titel\n\nText'))).toBeNull();
    expect(clipboardMarkdown(data('| nur | eine Zeile |'))).toBeNull();
  });
});
