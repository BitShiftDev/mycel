import { sanitizeToHtml } from '@mycel/markdown';
import { parseTable, toCellText, type TableModel } from './table-model';

/** Was davon gebraucht wird; `DataTransfer` passt. */
export interface ClipboardSource {
  getData(type: string): string;
}

/**
 * Format, unter dem Mycel Zellen zusätzlich als Markdown ablegt: Beim Einfügen bleiben so Links und
 * Hervorhebungen, die im Text mit Tabulatoren fehlen.
 */
export const MARKDOWN_TYPE = 'text/markdown';

type Block = string[][];

/**
 * Zellen aus der Zwischenablage als Markdown-Texte, zeilenweise: aus Mycel, als HTML-Tabelle aus
 * Excel, Calc, Sheets oder Word, sonst als Text mit Tabulatoren. `null`, wenn dort keine Tabelle
 * liegt oder nur leere Zellen.
 */
export function parseClipboardTable(data: ClipboardSource, document: Document): Block | null {
  const own = clipboardMarkdown(data);
  if (own) return own.cells.map((row) => [...row]);
  const block =
    parseHtmlTable(data.getData('text/html'), document) ??
    parseTabSeparated(data.getData('text/plain'));
  const trimmed = block && trimEmptyEnd(block);
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/** Die Tabelle, die Mycel als Markdown abgelegt hat; `null` für jeden anderen Text. */
export function clipboardMarkdown(data: ClipboardSource): TableModel | null {
  const text = data.getData(MARKDOWN_TYPE).trim();
  return text.startsWith('|') ? parseTable(text) : null;
}

/**
 * Die Tabelle, die beim Einfügen in den Text entstehen soll; die erste Zeile wird die Kopfzeile.
 * Strenger als {@link parseClipboardTable}, denn hier ist auch einfacher Text möglich: Es braucht
 * mindestens zwei Zeilen und Spalten, und bei Text mit Tabulatoren gleich viele in jeder Zeile.
 * Eingerückter Code, dessen Zeilen mit einem Tabulator beginnen, bleibt Text.
 */
export function clipboardTableModel(data: ClipboardSource, document: Document): TableModel | null {
  const own = clipboardMarkdown(data);
  if (own) return own;
  const html = parseHtmlTable(data.getData('text/html'), document);
  const text = html ? null : parseTabSeparated(data.getData('text/plain'));
  const isEven = text?.every((row) => row.length === text[0]!.length) ?? false;
  const source = html ?? (isEven && text!.some((row) => row[0] !== '') ? text : null);
  const block = source && trimEmptyEnd(source);
  const columns = block?.[0]?.length ?? 0;
  if (!block || block.length < 2 || columns < 2) return null;
  return { cells: block, align: Array.from({ length: columns }, () => null) };
}

/** Ganze markierte Spalten eines Tabellenblatts bringen sonst hunderte leere Zeilen mit. */
function trimEmptyEnd(block: Block): Block {
  let height = 0;
  let width = 0;
  block.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell === '') return;
      height = r + 1;
      width = Math.max(width, c + 1);
    }),
  );
  return block
    .slice(0, height)
    .map((row) => Array.from({ length: width }, (_, column) => row[column] ?? ''));
}

/** Zellentext ohne Leerraum an den Rändern der Zelle und ihrer Zeilen. */
function cellText(text: string): string {
  return toCellText(
    text
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .join('\n')
      .trim(),
  );
}

// --- HTML ---

const BLOCKS = 'p, div, li, h1, h2, h3, h4, h5, h6';

/** Nur wenn außer der einen Tabelle nichts da ist; aus einer Webseite kommt sonst Text abhanden. */
function parseHtmlTable(html: string, document: Document): Block | null {
  if (!/<table/i.test(html)) return null;
  // Gefiltert wie HTML aus Notizen und in einem eigenen Dokument, das auch keine Bilder lädt.
  const { body } = new DOMParser().parseFromString(sanitizeToHtml(html, document), 'text/html');
  const table = body.querySelector('table');
  if (!table) return null;
  const rows = [...table.rows];
  table.remove();
  if (body.textContent.trim() !== '' || body.querySelector('table')) return null;
  return fillSpans(rows);
}

/** Verbundene Zellen kennt Markdown nicht: Der Text steht in der ersten, die übrigen sind leer. */
function fillSpans(rows: readonly HTMLTableRowElement[]): Block {
  const block: Block = rows.map(() => []);
  rows.forEach((row, top) => {
    let left = 0;
    for (const cell of row.cells) {
      while (block[top]![left] !== undefined) left++;
      const bottom = Math.min(top + Math.max(cell.rowSpan, 1), rows.length);
      for (let r = top; r < bottom; r++) {
        for (let c = left; c < left + cell.colSpan; c++) block[r]![c] = '';
      }
      block[top]![left] = cellText(htmlText(cell));
      left += cell.colSpan;
    }
  });
  // Lücken unter verbundenen Zellen am Zeilenende.
  return block.map((row) => Array.from(row, (cell) => cell ?? ''));
}

/** Text eines Elements; nur `<br>` und Absätze brechen um, Umbrüche im HTML selbst zählen nicht. */
function htmlText(element: Element): string {
  let text = '';
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) text += (node.nodeValue ?? '').replace(/\s+/g, ' ');
    else if (node.nodeType === Node.ELEMENT_NODE) {
      const child = node as Element;
      if (child.tagName === 'BR') text += '\n';
      else if (child.matches(BLOCKS)) {
        text = `${text.trimEnd()}${text.trim() ? '\n' : ''}${htmlText(child).trim()}\n`;
      } else text += htmlText(child);
    }
  }
  return text;
}

// --- Text mit Tabulatoren ---

/**
 * Tabellenkalkulationen setzen Zellen mit Umbruch oder Tabulator in Anführungszeichen und
 * verdoppeln die darin.
 */
const QUOTED = /"((?:[^"]|"")*)"(?=[\t\n]|$)/y;

function parseTabSeparated(source: string): Block | null {
  if (!source.includes('\t')) return null;
  const text = source.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const block: Block = [[]];
  for (let at = 0; at <= text.length; at++) {
    QUOTED.lastIndex = at;
    const quoted = QUOTED.exec(text)?.[1];
    // Ohne Grund für die Anführungszeichen gehören sie zum Text.
    const isWrapped = quoted !== undefined && /[\t\n"]/.test(quoted);
    const start = at;
    if (isWrapped) at = QUOTED.lastIndex;
    else while (at < text.length && text[at] !== '\t' && text[at] !== '\n') at++;
    block.at(-1)!.push(cellText(isWrapped ? quoted.replaceAll('""', '"') : text.slice(start, at)));
    if (text[at] === '\n') block.push([]);
  }
  return block;
}
