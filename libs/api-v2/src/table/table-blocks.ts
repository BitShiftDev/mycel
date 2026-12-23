import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { cellSpan, parseTable, type TableModel } from './table-model';

/** Eine Tabelle im Dokument: ganze Zeilen vom Kopf bis zur letzten Zeile. */
export interface TableBlock {
  readonly from: number;
  readonly to: number;
  /** Was vor jeder Zeile steht, etwa `> ` im Zitat oder der Einzug einer Liste; sonst leer. */
  readonly prefix: string;
  /** Wie viele Zitate und Listen die Tabelle umgeben. */
  readonly quoteDepth: number;
  readonly listDepth: number;
}

/** Eine Tabelle samt Inhalt, wie der Editor sie zeigt. */
export interface TableContent extends TableBlock {
  /** Der Quelltext mit allem, was vor den Zeilen steht. */
  readonly text: string;
  readonly model: TableModel;
}

const CONTAINERS = new Set(['Blockquote', 'BulletList', 'OrderedList', 'ListItem']);

/** Zitatzeichen und Leerraum; mehr darf vor einer Tabelle nicht stehen, auch kein Listenzeichen. */
const PREFIX = /^[ \t>]*$/;

/** Was vor einer Zeile zum Zitat oder zum Einzug gehört, höchstens so viele `>` wie Zitate. */
function linePrefix(quoteDepth: number): RegExp {
  return new RegExp(`^(?:[ \\t]*>){0,${quoteDepth}}[ \\t]*`);
}

/** Der Quelltext ohne das, was in Zitaten und Listen vor jeder Zeile steht. */
function withoutPrefix(text: string, { prefix, quoteDepth }: TableBlock): string {
  if (prefix === '') return text;
  const pattern = linePrefix(quoteDepth);
  return text
    .split('\n')
    .map((line) => line.replace(pattern, ''))
    .join('\n');
}

/** Setzt vor jede Zeile einer Tabelle, was im Dokument davor gehört. */
export function withPrefix(source: string, { prefix }: TableBlock): string {
  return prefix === '' ? source : prefix + source.replaceAll('\n', `\n${prefix}`);
}

/**
 * Alle Tabellen im Dokument, auch in Zitaten, Callouts und Listen. Beginnt eine in der Zeile des
 * Listenzeichens, bleibt sie Quelltext: Ein Ersatz über ganze Zeilen verschluckte das Zeichen.
 */
export function findTables(state: EditorState): TableBlock[] {
  const tables: TableBlock[] = [];
  const visit = (parent: SyntaxNode, quoteDepth: number, listDepth: number): void => {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (CONTAINERS.has(node.name)) {
        visit(
          node,
          quoteDepth + (node.name === 'Blockquote' ? 1 : 0),
          listDepth + (node.name.endsWith('List') ? 1 : 0),
        );
      } else if (node.name === 'Table') {
        const { from } = state.doc.lineAt(node.from);
        const isNested = quoteDepth > 0 || listDepth > 0;
        const prefix = isNested ? state.sliceDoc(from, node.from) : '';
        if (!PREFIX.test(prefix)) continue;
        tables.push({ from, to: state.doc.lineAt(node.to).to, prefix, quoteDepth, listDepth });
      }
    }
  };
  visit(syntaxTree(state).topNode, 0, 0);
  return tables;
}

/**
 * Liest den Inhalt einer Tabelle; `null`, wenn sie nicht zu lesen ist. Steht sie unverändert in
 * `known`, gilt deren Modell weiter: Beim Tippen in einer Tabelle werden die anderen nicht gelesen.
 */
export function readTable(
  state: EditorState,
  table: TableBlock,
  known: readonly TableContent[] = [],
): TableContent | null {
  const text = state.sliceDoc(table.from, table.to);
  const same = known.find(
    (entry) => entry.text === text && entry.prefix.length === table.prefix.length,
  );
  const model = same?.model ?? parseTable(withoutPrefix(text, table));
  return model && { ...table, text, model };
}

/** Stelle einer Zelle im Dokument, ohne den Leerraum darum; `null`, wenn die Zeile kürzer ist. */
export function cellRange(
  state: EditorState,
  table: TableBlock,
  row: number,
  column: number,
): { from: number; to: number } | null {
  // Unter der Kopfzeile steht die Trennzeile.
  const number = state.doc.lineAt(table.from).number + (row === 0 ? 0 : row + 1);
  if (number > state.doc.lines) return null;
  const line = state.doc.line(number);
  const before =
    table.prefix === '' ? 0 : (linePrefix(table.quoteDepth).exec(line.text)?.[0].length ?? 0);
  const span = cellSpan(line.text.slice(before), column);
  const start = line.from + before;
  return span && { from: start + span.from, to: start + span.to };
}
