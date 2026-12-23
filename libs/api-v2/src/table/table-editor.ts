import { syntaxTree } from '@codemirror/language';
import {
  Facet,
  Prec,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { isSpellcheckEnabled } from '@mycel/markdown';
import type { IconRegistry } from '../icons/icon-registry';
import { TableController } from './table-controller';
import { emptyTable, parseTable, serializeTable } from './table-model';
import { tableUndoOffer } from './table-undo-offer';

/** Steuerung zu jedem Widget-Element, damit `updateDOM` die Oberfläche behalten kann. */
const controllers = new WeakMap<HTMLElement, TableController>();

class TableWidget extends WidgetType {
  constructor(
    readonly source: string,
    private readonly icons: IconRegistry | undefined,
  ) {
    super();
  }

  override eq(other: TableWidget): boolean {
    return other.source === this.source;
  }

  toDOM(view: EditorView): HTMLElement {
    const controller = new TableController(view, this.source, this.icons);
    controllers.set(controller.dom, controller);
    return controller.dom;
  }

  /**
   * Eine geänderte Tabelle behält ihre Oberfläche: Der Cursor in einer Zelle bleibt, wo er ist,
   * auch wenn jeder Tastendruck den Text der ganzen Tabelle neu schreibt.
   */
  override updateDOM(dom: HTMLElement, view: EditorView): boolean {
    const controller = controllers.get(dom);
    if (!controller) return false;
    controller.update(this.source, view);
    return true;
  }

  override destroy(dom: HTMLElement): void {
    controllers.get(dom)?.destroy();
    controllers.delete(dom);
  }

  override get estimatedHeight(): number {
    return (this.source.split('\n').length - 1) * 33 + 38;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

interface TableBlock {
  readonly from: number;
  readonly to: number;
}

function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/** Oberste Tabellen im Dokument, ganze Zeilen. */
function findTables(state: EditorState): TableBlock[] {
  const tables: TableBlock[] = [];
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'Table') continue;
    tables.push({ from: state.doc.lineAt(node.from).from, to: state.doc.lineAt(node.to).to });
  }
  return tables;
}

interface TableField {
  readonly decorations: DecorationSet;
  /** Tabellen, die gerade als Widget statt als Quelltext stehen. */
  readonly shown: readonly TableBlock[];
}

/**
 * Ersetzt Tabellen durch das Widget, solange die Auswahl sie nicht berührt; dort steht der
 * Quelltext, wie bei Formeln. Nur oberste Tabellen: In Listen und Zitaten gehören Zeichen am
 * Zeilenanfang nicht zur Tabelle, ein Ersatz über ganze Zeilen würde sie verschlucken.
 */
function build(state: EditorState, icons: IconRegistry | undefined): TableField {
  const ranges: Range<Decoration>[] = [];
  const shown: TableBlock[] = [];
  for (const table of findTables(state)) {
    if (touchesSelection(state, table.from, table.to)) continue;
    const source = state.sliceDoc(table.from, table.to);
    if (!parseTable(source)) continue;
    shown.push(table);
    ranges.push(
      Decoration.replace({ widget: new TableWidget(source, icons), block: true }).range(
        table.from,
        table.to,
      ),
    );
  }
  return { decorations: Decoration.set(ranges), shown };
}

/** Icons für Griffe und Knöpfe; ohne sie bleiben die Griffe leere Flächen. */
const tableIcons = Facet.define<IconRegistry | undefined, IconRegistry | undefined>({
  combine: (values) => values[0],
});

const tableField = StateField.define<TableField>({
  create: (state) => build(state, state.facet(tableIcons)),
  update(value, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
      return build(tr.state, tr.state.facet(tableIcons));
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/** Das Widget zu einer Tabelle, die bei `from` beginnt; `null`, wenn sie nicht gezeigt wird. */
function controllerAt(view: EditorView, from: number): TableController | null {
  for (const dom of view.dom.querySelectorAll<HTMLElement>('.cm-table-widget')) {
    if (view.posAtDOM(dom) === from) return controllers.get(dom) ?? null;
  }
  return null;
}

/**
 * Bringt den Cursor in die Tabelle, die bei `from` beginnt: in ihre erste Zelle (`start`) oder
 * die letzte (`end`). `false`, wenn dort keine Tabelle als Widget steht.
 */
export function focusTable(view: EditorView, from: number, where: 'start' | 'end'): boolean {
  const controller = controllerAt(view, from);
  if (!controller) return false;
  const table = view.state.field(tableField, false)?.shown.find((entry) => entry.from === from);
  const model = parseTable(view.state.sliceDoc(table?.from ?? from, table?.to ?? from));
  if (!model) return false;
  if (where === 'start') controller.focusCell(0, 0, 'start');
  else controller.focusCell(model.cells.length - 1, 0, 'end');
  return true;
}

/** Pfeiltaste vom Text aus in eine angrenzende Tabelle: der Cursor landet in einer Zelle. */
function enterTable(view: EditorView, direction: 'up' | 'down' | 'left' | 'right'): boolean {
  const { state } = view;
  const field = state.field(tableField, false);
  const range = state.selection.main;
  if (!field || !range.empty || field.shown.length === 0) return false;
  const line = state.doc.lineAt(range.head);
  if (direction === 'down' || direction === 'right') {
    const next = line.number < state.doc.lines ? state.doc.line(line.number + 1) : null;
    const table = next && field.shown.find((entry) => entry.from === next.from);
    if (!table) return false;
    if (direction === 'right' && range.head !== line.to) return false;
    if (direction === 'down' && !(view.moveVertically(range, true).head > line.to)) return false;
    return focusTable(view, table.from, 'start');
  }
  const previous = line.number > 1 ? state.doc.line(line.number - 1) : null;
  const table = previous && field.shown.find((entry) => entry.to === previous.to);
  if (!table) return false;
  if (direction === 'left' && range.head !== line.from) return false;
  if (direction === 'up' && !(view.moveVertically(range, false).head < line.from)) return false;
  return focusTable(view, table.from, 'end');
}

/**
 * Zellen prüfen die Rechtschreibung wie der Editor; wechselt dessen Schalter, ziehen die offenen
 * Zellen nach, statt erst beim nächsten Neuaufbau (Bauplan 9.1, Schritt 4).
 */
const spellcheckSync = ViewPlugin.fromClass(
  class {
    update(update: ViewUpdate): void {
      const enabled = isSpellcheckEnabled(update.state);
      if (enabled === isSpellcheckEnabled(update.startState)) return;
      for (const dom of update.view.dom.querySelectorAll<HTMLElement>('.cm-table-widget')) {
        controllers.get(dom)?.setSpellcheck(enabled);
      }
    }
  },
);

/**
 * Tabellen-Editor der Live Preview (Bauplan 5, P4): Zellen bearbeiten, ganze Zeilen und Spalten
 * markieren, per Menü ändern und per Klick ergänzen. Siehe `TableController`.
 */
export function tableEditor(icons?: IconRegistry): Extension {
  return [
    tableIcons.of(icons),
    tableField,
    spellcheckSync,
    tableUndoOffer,
    Prec.high(
      keymap.of([
        { key: 'ArrowDown', run: (view) => enterTable(view, 'down') },
        { key: 'ArrowUp', run: (view) => enterTable(view, 'up') },
        { key: 'ArrowRight', run: (view) => enterTable(view, 'right') },
        { key: 'ArrowLeft', run: (view) => enterTable(view, 'left') },
      ]),
    ),
  ];
}

/**
 * Setzt eine leere Tabelle an die Stelle des Cursors, mit Leerzeilen drumherum, und bringt den
 * Cursor in ihre erste Zelle. `columns` und `rows` zählen ohne Kopfzeile bei den Zeilen.
 */
export function insertTable(view: EditorView, columns = 3, rows = 2): void {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const text = serializeTable(emptyTable(columns, rows));
  const previous = line.number > 1 ? state.doc.line(line.number - 1) : null;
  const next = line.number < state.doc.lines ? state.doc.line(line.number + 1) : null;
  let from: number;
  let insert: string;
  if (line.text.trim() === '') {
    from = line.from;
    insert = `${previous && previous.text.trim() !== '' ? '\n' : ''}${text}\n`;
  } else {
    from = line.to;
    insert = `\n\n${text}\n${next && next.text.trim() !== '' ? '\n' : ''}`;
  }
  const tableFrom = from + insert.indexOf('|');
  view.dispatch({
    changes: { from, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
    userEvent: 'input.table',
  });
  view.focus();
  focusTable(view, tableFrom, 'start');
}
