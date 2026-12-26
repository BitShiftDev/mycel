import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import {
  Annotation,
  EditorState,
  Facet,
  Prec,
  StateField,
  type Extension,
  type ChangeSet,
  type Range,
  type Transaction,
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
import { t } from '@mycel/i18n';
import { isSpellcheckEnabled } from '@mycel/markdown';
import { isProseAt } from '../editor-tools/is-prose';
import { cellFieldOf, forgetCellField, setCellPlacer } from '../editor/cell-field';
import { refreshesEmbeds } from '../editor/embed-preview';
import { ownBlock } from '../editor/own-block';
import { enterText } from '../editor/text-start';
import type { IconRegistry } from '../icons/icon-registry';
import type { CellContext } from './table-cell-contents';
import { TableController } from './table-controller';
import { clipboardTableModel } from './table-clipboard';
import { findTables, readTable, type TableContent } from './table-blocks';
import { emptyTable, escapeCellText, serializeTable } from './table-model';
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
    readonly table: TableContent,
    private readonly context: TableContext,
  ) {
    super();
  }

  private isNestedLike({ table }: TableWidget): boolean {
    return table.quoteDepth === this.table.quoteDepth && table.listDepth === this.table.listDepth;
  }

  override eq(other: TableWidget): boolean {
    return other.table.text === this.table.text && this.isNestedLike(other);
  }

  toDOM(view: EditorView): HTMLElement {
    const { icons, content } = this.context;
    const controller = new TableController(view, this.table.model, icons, content);
    const { dom } = controller;
    const { quoteDepth, listDepth } = this.table;
    if (quoteDepth > 0) {
      dom.classList.add('HyperMD-quote');
      dom.classList.toggle('HyperMD-quote-nested', quoteDepth > 1);
      dom.style.setProperty('--mycel-quote-depth', String(quoteDepth));
    } else if (listDepth > 0) {
      dom.classList.add('mod-list');
      dom.style.setProperty('--mycel-list-depth', String(listDepth));
    }
    controllers.set(dom, controller);
    return dom;
  }

  /**
   * Eine geänderte Tabelle behält ihre Oberfläche: Der Cursor in einer Zelle bleibt, wo er ist,
   * auch wenn ein Tastendruck den Text der ganzen Tabelle neu schreibt.
   */
  override updateDOM(dom: HTMLElement, view: EditorView, from: TableWidget): boolean {
    const controller = controllers.get(dom);
    if (!controller || !this.isNestedLike(from)) return false;
    controller.update(this.table.model, view);
    return true;
  }

  override destroy(dom: HTMLElement): void {
    controllers.get(dom)?.destroy();
    controllers.delete(dom);
  }

  override get estimatedHeight(): number {
    return this.table.model.cells.length * 33 + 38;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

interface TableField {
  readonly decorations: DecorationSet;
  /** Tabellen, die gerade als Widget statt als Quelltext stehen. */
  readonly shown: readonly TableContent[];
  /**
   * Der Cursor steht noch, wo er beim Öffnen der Notiz war, also an ihrem Anfang. Beginnt sie mit
   * einer Tabelle, hat ihn niemand dorthin gesetzt, und sie bleibt eine Tabelle.
   */
  readonly isUntouched: boolean;
}

/**
 * Ersetzt Tabellen durch das Widget, solange die Auswahl sie nicht berührt; dort steht der
 * Quelltext, wie bei Formeln.
 */
function build(
  state: EditorState,
  isUntouched: boolean,
  known: readonly TableContent[] = [],
): TableField {
  const context = state.facet(tableContext);
  const ranges: Range<Decoration>[] = [];
  const shown: TableContent[] = [];
  for (const block of findTables(state)) {
    if (!isUntouched && touchesSelection(state, block.from, block.to)) continue;
    const table = readTable(state, block, known);
    if (!table) continue;
    shown.push(table);
    ranges.push(
      Decoration.replace({ widget: new TableWidget(table, context), block: true }).range(
        table.from,
        table.to,
      ),
    );
  }
  return { decorations: Decoration.set(ranges), shown, isUntouched };
}

const tableContext = Facet.define<TableContext, TableContext>({
  combine: (values) => values[0] ?? {},
});

function isAtStart(state: EditorState): boolean {
  const { ranges, main } = state.selection;
  return ranges.length === 1 && main.empty && main.head === 0;
}

/** Ob der Cursor nach einer Änderung noch als unberührt gilt, siehe `TableField.isUntouched`. */
function staysUntouched(value: TableField, tr: Transaction): boolean {
  if (!value.isUntouched || !isAtStart(tr.state)) return false;
  // Rückgängig setzt den Cursor nur dorthin zurück, wo er schon stand.
  return !tr.selection || tr.isUserEvent('undo') || tr.isUserEvent('redo');
}

const tableField = StateField.define<TableField>({
  create: (state) => build(state, isAtStart(state)),
  update(value, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
      return build(tr.state, staysUntouched(value, tr), value.shown);
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/** Wo der Cursor in der Zelle nach einem Vorschlag steht, als Stelle im Dokument. */
const cellCaret = Annotation.define<number>();

/**
 * Ein Vorschlag, etwa das Ziel eines Links, gilt der Zelle, in der man schreibt: Ein `|` darin wird
 * maskiert, und der Cursor des Editors bleibt, wo er ist. Käme er in die Tabelle, stünde statt ihr
 * der Quelltext da.
 */
function completeInCell(): Extension {
  let editor: EditorView | null = null;
  const filter = EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || !tr.isUserEvent('input.complete')) return tr;
    if (!editor || !cellFieldOf(editor)) return tr;
    const changes: { from: number; to: number; insert: string }[] = [];
    const { head } = tr.newSelection.main;
    let caret = head;
    tr.changes.iterChanges((from, to, fromB, toB, inserted) => {
      const text = inserted.toString();
      const insert = escapeCellText(text);
      changes.push({ from, to, insert });
      if (head >= toB) caret += insert.length - text.length;
      else if (head > fromB) {
        caret += escapeCellText(text.slice(0, head - fromB)).length - (head - fromB);
      }
    });
    return [{ changes, annotations: cellCaret.of(caret), userEvent: 'input.complete' }];
  });
  const connect = ViewPlugin.define((view) => {
    editor = view;
    return { destroy: () => (editor = null) };
  });
  return [filter, connect];
}

/** Die Tabelle, mit der die Notiz beginnt, solange der Cursor unberührt davor steht. */
function untouchedTable(state: EditorState): TableContent | null {
  const field = state.field(tableField, false);
  const first = field?.isUntouched ? field.shown[0] : undefined;
  return first?.from === 0 ? first : null;
}

/**
 * Tippen vor einer Tabelle, mit der die Notiz beginnt, setzt einen Absatz darüber. Der Cursor steht
 * dort unsichtbar in ihrer ersten Zeile; das Zeichen machte sie sonst kaputt.
 */
const typeAboveTable = EditorState.transactionFilter.of((tr) => {
  const isTyped = tr.isUserEvent('input');
  if (!tr.docChanged || (!isTyped && !tr.isUserEvent('delete'))) return tr;
  if (!untouchedTable(tr.startState)) return tr;
  let isAtTop = true;
  let isDeleting = false;
  let inserted = '';
  tr.changes.iterChanges((from, to, _fromB, _toB, text) => {
    isAtTop &&= from === 0;
    isDeleting ||= to > from;
    inserted += text.toString();
  });
  if (!isAtTop || inserted.endsWith('\n\n')) return tr;
  if (!isTyped) return [];
  // Die Tabelle selbst schreibt ihre Zellen neu.
  if (isDeleting) return tr;
  if (inserted.trim() === '') {
    return [
      { changes: { from: 0, insert: inserted }, selection: { anchor: 0 }, userEvent: 'input' },
    ];
  }
  const gap = inserted.endsWith('\n') ? '\n' : '\n\n';
  return [tr, { changes: { from: inserted.length, insert: gap }, sequential: true }];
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
  if (where === 'start') controller.focusCell(0, 0, 'start');
  else controller.focusCell(Number.POSITIVE_INFINITY, 0, 'end');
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
    if (untouchedTable(state)) return focusTable(view, 0, 'start');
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
    constructor(private readonly view: EditorView) {
      setCellPlacer(view, (anchor, head) =>
        [...view.dom.querySelectorAll<HTMLElement>('.cm-table-widget')].some((dom) =>
          controllers.get(dom)?.placeCursor(anchor, head),
        ),
      );
    }

    destroy(): void {
      setCellPlacer(this.view, null);
      forgetCellField(this.view);
    }

    update(update: ViewUpdate): void {
      for (const tr of update.transactions) {
        // Wer den Cursor in den Text setzt, meint nicht mehr die Zelle von vorher.
        if (tr.selection && !cellFieldOf(update.view)) forgetCellField(update.view);
        const caret = tr.annotation(cellCaret);
        const input = caret === undefined ? null : cellFieldOf(update.view)?.input;
        const dom = input?.closest<HTMLElement>('.cm-table-widget');
        if (dom) controllers.get(dom)?.completeAt(caret!);
      }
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
  {
    eventHandlers: {
      focus: (event, view) => {
        if (event.target === view.contentDOM) forgetCellField(view);
      },
    },
  },
);

/** Zellen aus einer Tabelle oder Tabellenkalkulation werden im Text eine Tabelle. */
const pasteAsTable = EditorView.domEventHandlers({
  paste(event, view) {
    const data = event.clipboardData;
    const { state } = view;
    if (!data || state.readOnly) return false;
    if (!isProseAt(state, state.selection.main.from, { properties: false })) return false;
    const model = clipboardTableModel(data, view.dom.ownerDocument);
    if (!model) return false;
    const { changes, anchor } = placement(state, serializeTable(model), 'input.paste');
    const text = data.getData('text/plain').replace(/\r\n?/g, '\n');
    // Erst als Text, dann als Tabelle: So führt ein Rückgängig zum Text und nicht ins Leere.
    const isolated = isolateHistory.of('full');
    const asText = state.update(state.replaceSelection(text), {
      userEvent: 'input.paste',
      annotations: isolated,
    });
    if (text !== '') view.dispatch(asText);
    view.dispatch({
      changes: text === '' ? changes : asText.changes.invert(state.doc).compose(changes),
      selection: { anchor },
      scrollIntoView: true,
      userEvent: 'input.paste',
      annotations: isolated,
    });
    view.focus();
    if (text !== '') {
      view.plugin(tableUndoOffer)?.show(t('table.pastedAsTable'), t('table.keepAsText'));
    }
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
    typeAboveTable,
    completeInCell(),
    cellSync,
    tableUndoOffer,
    pasteAsTable,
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
 * Die Änderung, die eine Tabelle an die Stelle des Cursors setzt, mit Leerzeilen drumherum. `anchor`
 * liegt dahinter, `start` ist ihr Anfang. Markierter Text weicht ihr nur beim Einfügen aus der
 * Zwischenablage.
 */
function placement(
  state: EditorState,
  text: string,
  userEvent: string,
): { changes: ChangeSet; anchor: number; start: number } {
  if (untouchedTable(state)) {
    const changes = state.changes({ from: 0, insert: `${text}\n\n` });
    return { changes, anchor: text.length + 1, start: 0 };
  }
  const selected = state.selection.main;
  const pos = userEvent === 'input.paste' ? selected.to : selected.head;
  const { from, insert } = ownBlock(state.doc, pos, text);
  const replaced = userEvent === 'input.paste' ? [{ from: selected.from, to: selected.to }] : [];
  const changes = state.changes([...replaced, { from, insert }]);
  const anchor = changes.mapPos(from, 1);
  return { changes, anchor, start: anchor - insert.length + insert.indexOf('|') };
}

/**
 * Setzt eine leere Tabelle an die Stelle des Cursors und bringt ihn in ihre erste Zelle. `columns`
 * und `rows` zählen ohne Kopfzeile bei den Zeilen.
 */
export function insertTable(view: EditorView, columns = 3, rows = 2): void {
  enterText(view);
  const userEvent = 'input.table';
  const source = serializeTable(emptyTable(columns, rows));
  const { changes, anchor, start } = placement(view.state, source, userEvent);
  view.dispatch({ changes, selection: { anchor }, scrollIntoView: true, userEvent });
  view.focus();
  focusTable(view, start, 'start');
}
