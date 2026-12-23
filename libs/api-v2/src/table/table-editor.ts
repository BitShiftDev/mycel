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
import { refreshesEmbeds } from '../editor/embed-preview';
import type { IconRegistry } from '../icons/icon-registry';
import type { CellContext } from './table-cell-contents';
import { TableController } from './table-controller';
import { clipboardMarkdown } from './table-clipboard';
import { emptyTable, parseTable, serializeTable } from './table-model';
import { tableUndoOffer } from './table-undo-offer';

/** Steuerung zu jedem Widget-Element, damit `updateDOM` die Oberfläche behalten kann. */
const controllers = new WeakMap<HTMLElement, TableController>();

/** Was der Editor den Tabellen mitgibt. */
interface TableContext {
  /** Für Griffe und Knöpfe; ohne sie bleiben die Griffe leere Flächen. */
  readonly icons?: IconRegistry | undefined;
  /** Für Formeln und Einbettungen; ohne ihn steht ihr Quelltext da. */
  readonly content?: CellContext | undefined;
}

class TableWidget extends WidgetType {
  constructor(
    readonly source: string,
    private readonly context: TableContext,
  ) {
    super();
  }

  override eq(other: TableWidget): boolean {
    return other.source === this.source;
  }

  toDOM(view: EditorView): HTMLElement {
    const controller = new TableController(
      view,
      this.source,
      this.context.icons,
      this.context.content,
    );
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
function build(state: EditorState, context: TableContext): TableField {
  const ranges: Range<Decoration>[] = [];
  const shown: TableBlock[] = [];
  for (const table of findTables(state)) {
    if (touchesSelection(state, table.from, table.to)) continue;
    const source = state.sliceDoc(table.from, table.to);
    if (!parseTable(source)) continue;
    shown.push(table);
    ranges.push(
      Decoration.replace({ widget: new TableWidget(source, context), block: true }).range(
        table.from,
        table.to,
      ),
    );
  }
  return { decorations: Decoration.set(ranges), shown };
}

const tableContext = Facet.define<TableContext, TableContext>({
  combine: (values) => values[0] ?? {},
});

const tableField = StateField.define<TableField>({
  create: (state) => build(state, state.facet(tableContext)),
  update(value, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
      return build(tr.state, tr.state.facet(tableContext));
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
 * Zellen nach, statt erst beim nächsten Neuaufbau (Bauplan 9.1, Schritt 4). Ebenso, wenn eine
 * eingebettete Datei erst nach dem Öffnen der Notiz in den Vault kommt.
 */
const cellSync = ViewPlugin.fromClass(
  class {
    update(update: ViewUpdate): void {
      const enabled = isSpellcheckEnabled(update.state);
      const isSwitched = enabled !== isSpellcheckEnabled(update.startState);
      const isRefreshed = refreshesEmbeds(update);
      if (!isSwitched && !isRefreshed) return;
      for (const dom of update.view.dom.querySelectorAll<HTMLElement>('.cm-table-widget')) {
        const controller = controllers.get(dom);
        if (isSwitched) controller?.setSpellcheck(enabled);
        if (isRefreshed) controller?.retryMissingEmbeds();
      }
    }
  },
);

/** In einer Tabelle kopierte Zellen werden im Text daneben wieder eine Tabelle. */
const pasteCopiedCells = EditorView.domEventHandlers({
  paste(event, view) {
    const model = event.clipboardData && clipboardMarkdown(event.clipboardData);
    if (!model || view.state.readOnly) return false;
    placeTable(view, serializeTable(model), 'input.paste');
    return true;
  },
});

/**
 * Tabellen-Editor der Live Preview (Bauplan 5, P4): Zellen bearbeiten, ganze Zeilen und Spalten
 * markieren, ziehen, per Menü ändern und per Klick ergänzen. Siehe `TableController`.
 */
export function tableEditor(icons?: IconRegistry, content?: CellContext): Extension {
  return [
    tableContext.of({ icons, content }),
    tableField,
    cellSync,
    tableUndoOffer,
    pasteCopiedCells,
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
 * Setzt eine Tabelle an die Stelle des Cursors, mit Leerzeilen drumherum, und den Cursor dahinter.
 * Liefert, wo sie beginnt. Markierter Text weicht ihr nur beim Einfügen aus der Zwischenablage.
 */
function placeTable(view: EditorView, text: string, userEvent: string): number {
  const { state } = view;
  const selected = state.selection.main;
  const line = state.doc.lineAt(userEvent === 'input.paste' ? selected.to : selected.head);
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
  const replaced = userEvent === 'input.paste' ? [{ from: selected.from, to: selected.to }] : [];
  const changes = state.changes([...replaced, { from, insert }]);
  const end = changes.mapPos(from, 1);
  view.dispatch({ changes, selection: { anchor: end }, scrollIntoView: true, userEvent });
  view.focus();
  return end - insert.length + insert.indexOf('|');
}

/**
 * Setzt eine leere Tabelle an die Stelle des Cursors und bringt ihn in ihre erste Zelle. `columns`
 * und `rows` zählen ohne Kopfzeile bei den Zeilen.
 */
export function insertTable(view: EditorView, columns = 3, rows = 2): void {
  const from = placeTable(view, serializeTable(emptyTable(columns, rows)), 'input.table');
  focusTable(view, from, 'start');
}
