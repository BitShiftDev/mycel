import { isolateHistory, redo, undo } from '@codemirror/commands';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { currentLanguage, formatNumber, t, textComparer } from '@mycel/i18n';
import { isSpellcheckEnabled } from '@mycel/markdown';
import { setCellField } from '../editor/cell-field';
import type { IconRegistry } from '../icons/icon-registry';
import { Menu } from '../menu/menu';
import { showNotice } from '../notice/notice';
import { cellRange, findTables, withPrefix, type TableBlock } from './table-blocks';
import { CellContents, type CellContext } from './table-cell-contents';
import { visibleText } from './table-cell-text';
import { MARKDOWN_TYPE, parseClipboardTable } from './table-clipboard';
import { trackDrag, type Drag, type DragOptions } from './table-drag';
import { gapAt, slotAt } from './table-geometry';
import {
  canMove,
  fillRangeMenu,
  fillTableMenu,
  fillTargetMenu,
  type TableMenuActions,
  type TableTarget,
} from './table-menu';
import {
  clearCells,
  columnCount,
  deleteColumns,
  deleteRows,
  duplicateColumns,
  duplicateRows,
  insertColumn,
  insertRow,
  moveColumn,
  moveColumnsTo,
  moveRow,
  moveRowsTo,
  pasteCells,
  pickCells,
  rowCount,
  serializeTable,
  setAlign,
  setCell,
  sortByColumn,
  toCellText,
  toInputText,
  toTabSeparated,
  type TableAlign,
  type TableModel,
} from './table-model';
import { tableUndoOffer } from './table-undo-offer';

/** Ganze Zeilen oder ganze Spalten. */
interface LineSelection {
  readonly kind: 'row' | 'column';
  readonly items: ReadonlySet<number>;
  /** Letzter einzeln angeklickter Griff; von dort reicht Umschalt+Klick einen Bereich auf. */
  readonly anchor: number;
}

interface CellPosition {
  readonly row: number;
  readonly column: number;
}

/** Ein Rechteck von Zellen: Es beginnt bei `anchor`, `head` wandert mit Maus oder Pfeiltasten. */
interface RangeSelection {
  readonly kind: 'cells';
  readonly anchor: CellPosition;
  readonly head: CellPosition;
}

/** Was in einer Tabelle markiert ist. */
type TableSelection = LineSelection | RangeSelection;

/** Zeilen und Spalten, in deren Schnitt die markierten Zellen liegen; aufsteigend. */
interface PickedCells {
  readonly rows: readonly number[];
  readonly columns: readonly number[];
}

/** Stelle des Cursors in einer Zelle; eine Zahl zählt die Zeichen davor. */
type Caret = 'start' | 'end' | number;

/** Wohin der Fokus nach einer Änderung kommt, wenn die Tabelle neu aufgebaut wurde. */
type PendingFocus =
  | { row: number; column: number; caret: Caret }
  | { handle: 'row' | 'column'; index: number }
  | 'root'
  | null;

/** Kante, an der ein Klick auf das Plus einfügt; `at` zählt wie in `insertRow` und `insertColumn`. */
interface InsertEdge {
  readonly kind: 'row' | 'column';
  readonly at: number;
}

/** Abstand zwischen einem Griff und seinem Menü. */
const MENU_GAP = 4;

/** So nah muss die Maus einer Kante in den Zellen kommen, damit die Einfügelinie erscheint. */
const EDGE_REACH = 4;
/** An den Griffen ist es der Radius des Plus, das dort steht. */
const EDGE_REACH_AT_HANDLE = 8;
/** Vor der ersten Spalte steht das Plus weiter innen, neben dem Griff der Ecke. */
const EDGE_REACH_AT_START = 28;

/** Ab diesem Weg ist es Ziehen und kein Klick mit unruhiger Hand. */
const DRAG_THRESHOLD = 4;

/** Ab so vielen Zeilen hält die Tabelle beim Schreiben ihre Spalten fest, siehe `holdColumns`. */
const LONG_TABLE = 100;
/** So lange nach der letzten Eingabe bekommen die Spalten die Breite, die sie brauchen. */
const SETTLE_MS = 400;

/** Schritt je Pfeiltaste. */
const ARROWS: Readonly<Record<string, CellPosition>> = {
  ArrowUp: { row: -1, column: 0 },
  ArrowDown: { row: 1, column: 0 },
  ArrowLeft: { row: 0, column: -1 },
  ArrowRight: { row: 0, column: 1 },
};

/** Bedienelemente in einer Zelle, die ihre Klicks selbst brauchen. */
const CONTROLS = 'button, audio, video';

const HANDLES = '.table-col-handle, .table-row-handle, .table-corner-handle';

/**
 * Ab so vielen Zeichen ohne Leerraum gilt ein Wort als überlang, etwa eine Webadresse. Alles
 * darunter bleibt ganz, die längsten üblichen deutschen Zusammensetzungen eingeschlossen.
 */
const LONG_WORD = 40;

/**
 * Eine Spalte ist mindestens so breit wie ihr längstes Wort. Nur ein überlanges darf umbrechen,
 * sonst schöbe eine einzige Webadresse die übrigen Spalten aus dem Bild.
 */
function markLongWord(el: HTMLElement, text: string): void {
  const long = text.split(/\s+/).some((word) => word.length > LONG_WORD);
  el.classList.toggle('mod-long-word', long);
}

/** Was der Browser als Eingabe meldet, in den Worten des Editors; nur Tippen fasst er zusammen. */
function userEventOf(inputType: string | undefined): string {
  if (inputType?.startsWith('format')) return 'input.format';
  return inputType === 'insertFromPaste' ? 'input.paste' : 'input.type';
}

/** Alle ganzen Zahlen von der kleineren bis zur größeren. */
function span(a: number, b: number): number[] {
  const from = Math.min(a, b);
  return Array.from({ length: Math.abs(a - b) + 1 }, (_, index) => from + index);
}

function samePosition(a: CellPosition, b: CellPosition): boolean {
  return a.row === b.row && a.column === b.column;
}

/**
 * Die Oberfläche einer Tabelle in der Live Preview (Bauplan 5, P4): Zellen zum Bearbeiten,
 * Griffe, die ganze Zeilen und Spalten markieren, dazu ein Menü öffnen und sich ziehen lassen,
 * eine Einfügelinie zwischen Zeilen und Spalten und Leisten zum Anhängen. Ziehen über Zellen
 * markiert ein Rechteck. Reines DOM; Quelle der Wahrheit bleibt der Text im Editor, jede Änderung geht
 * als Editor-Änderung durch (Rückgängig, Speichern).
 *
 * In Ruhe sieht die Tabelle aus wie Text; Griffe und Knöpfe erscheinen, solange die Maus über ihr
 * steht oder der Fokus in ihr ist. Ob sie zu sehen sind, entscheidet allein `table-editor.css`.
 *
 * Bewusst anders als im Vorbild: Die Griffe sind per Tastatur erreichbar (Strg+Pfeil aus einer
 * Zelle), Löschen geschieht sofort und bietet „Rückgängig“ an. Ein Griff öffnet sein Menü schon beim
 * einfachen Klick, nicht erst beim Rechtsklick.
 */
export class TableController {
  readonly dom: HTMLElement;
  /** So breit wie die Tabelle; der Knopf für den Quelltext sitzt daran und scrollt nicht mit. */
  private readonly frame: HTMLElement;
  private readonly wrapper: HTMLElement;
  /** Rollt mit der Tabelle; daran richten sich die Linie und die Leisten aus. */
  private readonly canvas: HTMLElement;
  /** Zeigt, wo eingefügt oder beim Ziehen abgelegt wird. */
  private readonly line: HTMLElement;
  private table: HTMLTableElement | null = null;
  private cells: HTMLTableCellElement[][] = [];
  private model: TableModel;
  private selection: TableSelection | null = null;
  /** Ob Zellen oder Griffe gerade als markiert gezeichnet sind. */
  private hasPaintedSelection = false;
  private menu: Menu | null = null;
  /** Griff, dessen Menü offen ist, und der, auf den man bei offenem Menü gedrückt hat. */
  private menuHandle: Element | null = null;
  private pressedOpen: Element | null = null;
  private composing = false;
  /** Zelle unter der Maus und Zelle mit dem Cursor: An ihrer Zeile und Spalte steht der Griff. */
  private hovered: Element | null = null;
  private entered: Element | null = null;
  private edge: InsertEdge | null = null;
  private drag: Drag | null = null;
  private pendingFocus: PendingFocus = null;
  /** Stelle im Dokument, an der es nach einem Vorschlag weitergeht. */
  private pendingCaret: number | null = null;
  /** Zuletzt benutzte Zelle; dort geht es weiter, wenn nur die Tabelle den Fokus hat. */
  private last: CellPosition = { row: 0, column: 0 };
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly contents: CellContents;
  private readonly doc: Document;

  constructor(
    private view: EditorView,
    model: TableModel,
    private readonly icons?: IconRegistry,
    content?: CellContext,
  ) {
    this.doc = view.dom.ownerDocument;
    this.contents = new CellContents(content, () => this.view.requestMeasure());
    this.model = model;
    this.dom = this.doc.createElement('div');
    this.dom.className = 'cm-embed-block cm-table-widget';
    this.dom.tabIndex = -1;
    this.wrapper = this.doc.createElement('div');
    this.wrapper.className = 'table-wrapper';
    this.canvas = this.doc.createElement('div');
    this.canvas.className = 'table-canvas';
    this.line = this.doc.createElement('div');
    this.line.className = 'table-line';
    this.canvas.append(this.line, this.appendBar('column'), this.appendBar('row'));
    this.wrapper.append(this.canvas);
    this.frame = this.doc.createElement('div');
    this.frame.className = 'table-frame';
    this.frame.append(this.wrapper, this.sourceButton());
    this.dom.append(this.frame);
    this.dom.addEventListener('keydown', (event) => this.onKeyDown(event));
    this.dom.addEventListener('contextmenu', (event) => this.onContextMenu(event));
    this.dom.addEventListener('paste', (event) => this.onPaste(event));
    // Bilder bekommen ihre Höhe erst nach dem Laden; `load` steigt nicht auf.
    this.dom.addEventListener('load', () => this.view.requestMeasure(), true);
    this.trackCell();
    this.trackPointer();
    this.build();
  }

  // --- Verbindung zum Editor ---

  /** Legt die Rechtschreibprüfung der Zellen um, wenn der Schalter des Editors wechselt. */
  setSpellcheck(enabled: boolean): void {
    for (const input of this.dom.querySelectorAll<HTMLTextAreaElement>('.table-cell-input')) {
      input.spellcheck = enabled;
    }
  }

  /** Zeigt Einbettungen, deren Datei inzwischen im Vault liegt. */
  retryMissingEmbeds(): void {
    this.contents.retryMissing();
  }

  /** Neuer Stand des Textes: Zellen angleichen, bei geänderter Form neu aufbauen. */
  update(next: TableModel, view: EditorView): void {
    this.view = view;
    const before = this.model;
    const sameShape =
      next.cells.length === before.cells.length && next.align.length === before.align.length;
    // Ein offenes Menü meint Zeilen und Spalten von vorhin, ebenso ein angefangenes Ziehen.
    this.menu?.hide();
    this.drag?.cancel();
    const focused = this.focusedCell();
    this.model = next;
    this.clampSelection();
    if (sameShape) this.patch(before);
    else this.build();
    const target = this.pendingFocus;
    this.pendingFocus = null;
    if (target) this.focusPending(target);
    else if (focused && !sameShape) this.focusCell(focused.row, focused.column, 'end');
    if (this.selection || this.hasPaintedSelection) this.paintSelection();
    if (this.pendingCaret !== null) this.resumeAt(this.pendingCaret);
    this.pendingCaret = null;
  }

  /** Ein Vorschlag ändert gleich den Text der Zelle; `position` ist danach die des Cursors. */
  completeAt(position: number): void {
    this.pendingCaret = position;
  }

  /** Setzt den Cursor der Zelle an eine Stelle im Dokument; ein Leerzeichen davor bleibt stehen. */
  private resumeAt(position: number): void {
    const input = this.focusedInput();
    const cell = input && this.cellRangeOf(input);
    if (!input || !cell) return;
    const { state } = this.view;
    const before = toInputText(state.sliceDoc(cell.from, position));
    input.value = before + toInputText(state.sliceDoc(position, Math.max(position, cell.to)));
    input.setSelectionRange(before.length, before.length);
  }

  private cellRangeOf(input: HTMLTextAreaElement): { from: number; to: number } | null {
    const table = this.range();
    const { row, column } = this.positionOf(input);
    return table && cellRange(this.view.state, table, row, column);
  }

  /** Stelle des Cursors einer Zelle im Dokument, siehe {@link CellField}. */
  private caretPosition(input: HTMLTextAreaElement): number | null {
    const selection = this.selectionIn(input);
    return selection && selection.anchor === selection.head ? selection.head : null;
  }

  private selectionIn(input: HTMLTextAreaElement): { anchor: number; head: number } | null {
    const cell = this.cellRangeOf(input);
    if (!cell) return null;
    // Leerraum am Ende steht im Feld, aber noch nicht im Text.
    const at = (index: number) =>
      Math.min(cell.from + toCellText(input.value.slice(0, index)).length, cell.to);
    const [from, to] = [at(input.selectionStart), at(input.selectionEnd)];
    const isBackward = input.selectionDirection === 'backward';
    return { anchor: isBackward ? to : from, head: isBackward ? from : to };
  }

  /** Setzt den Cursor in die Zelle zu einer Stelle im Dokument; `false` neben den Zellen. */
  placeCursor(anchor: number, head: number): boolean {
    const table = this.range();
    const { state } = this.view;
    if (!table || Math.min(anchor, head) < table.from || Math.max(anchor, head) > table.to) {
      return false;
    }
    const line = state.doc.lineAt(head).number - state.doc.lineAt(table.from).number;
    // Unter der Kopfzeile steht die Trennzeile.
    if (line === 1) return false;
    const row = line === 0 ? 0 : line - 1;
    for (let column = columnCount(this.model) - 1; column >= 0; column--) {
      const cell = cellRange(state, table, row, column);
      // Zellen reichen bis zum Strich davor; die erste nimmt auch, was links von ihr steht.
      if (!cell || (column > 0 && head < cell.from && !this.isPadding(head, cell.from))) continue;
      const at = (pos: number) =>
        toInputText(state.sliceDoc(cell.from, Math.min(Math.max(pos, cell.from), cell.to))).length;
      this.focusCell(row, column);
      const [start, end] = [at(anchor), at(head)];
      this.focusedInput()?.setSelectionRange(
        Math.min(start, end),
        Math.max(start, end),
        end < start ? 'backward' : 'forward',
      );
      return true;
    }
    return false;
  }

  private isPadding(from: number, to: number): boolean {
    return this.view.state.sliceDoc(from, to).trim() === '';
  }

  destroy(): void {
    this.releaseColumns();
    this.menu?.hide();
    this.drag?.cancel();
    this.watchOutside(false);
    this.contents.clear();
  }

  /** Die Stelle im Dokument; `null`, wenn die Tabelle nicht mehr im Text steht. */
  range(): TableBlock | null {
    let pos: number;
    try {
      pos = this.view.posAtDOM(this.dom);
    } catch {
      return null;
    }
    return findTables(this.view.state).find(({ from }) => from === pos) ?? null;
  }

  /** Bringt den Cursor in eine Zelle. */
  focusCell(row: number, column: number, caret: Caret = 'end'): void {
    const r = Math.min(Math.max(row, 0), rowCount(this.model) - 1);
    const c = Math.min(Math.max(column, 0), columnCount(this.model) - 1);
    const cell = this.cells[r]?.[c];
    const input = cell?.querySelector<HTMLTextAreaElement>('.table-cell-input');
    if (!cell || !input) return;
    // Entweder ist etwas markiert oder man schreibt; beides zugleich wäre nicht zu unterscheiden.
    if (this.selection) this.clearSelection();
    this.last = { row: r, column: c };
    cell.classList.add('is-editing');
    input.hidden = false;
    input.focus({ preventScroll: false });
    const at = caret === 'start' ? 0 : caret === 'end' ? input.value.length : caret;
    input.setSelectionRange(at, at);
  }

  /** Zurück in ein Feld, etwa aus einem Menü, mit der Auswahl von vorher. */
  private resumeCell(input: HTMLTextAreaElement, row: number, column: number): boolean {
    if (!input.isConnected) return false;
    const { selectionStart, selectionEnd, selectionDirection } = input;
    this.focusCell(row, column);
    input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    return true;
  }

  private focusPending(target: NonNullable<PendingFocus>): void {
    if (target === 'root') this.dom.focus({ preventScroll: true });
    else if ('handle' in target) this.handleEl(target.handle, target.index)?.focus();
    else this.focusCell(target.row, target.column, target.caret);
  }

  private get editable(): boolean {
    return this.view.state.facet(EditorView.editable) && !this.view.state.readOnly;
  }

  // --- Aufbau ---

  private build(): void {
    const table = this.doc.createElement('table');
    table.className = 'table-editor';
    const thead = this.doc.createElement('thead');
    const tbody = this.doc.createElement('tbody');
    this.contents.clear();
    this.cells = [];
    this.model.cells.forEach((cells, row) => {
      const tr = this.doc.createElement('tr');
      const rowEls: HTMLTableCellElement[] = [];
      cells.forEach((text, column) => {
        const cell = this.buildCell(row, column, text);
        rowEls.push(cell);
        tr.append(cell);
      });
      this.cells.push(rowEls);
      (row === 0 ? thead : tbody).append(tr);
    });
    table.append(thead, tbody);
    this.table?.remove();
    this.table = table;
    this.canvas.prepend(table);
    this.dom.classList.toggle('is-readonly', !this.editable);
    this.hovered = null;
    this.entered = null;
    this.showEdge(null);
    this.paintSelection();
  }

  /** Merkt sich, in welcher Zelle gearbeitet wird, damit nur deren Griffe erscheinen. */
  private trackCell(): void {
    const cellOf = (target: EventTarget | null) =>
      (target as Element | null)?.closest('.table-cell') ?? null;
    this.wrapper.addEventListener('pointerover', (event) => {
      this.hovered = cellOf(event.target);
      this.paintHandles();
    });
    this.wrapper.addEventListener('pointerleave', () => {
      this.hovered = null;
      this.paintHandles();
    });
    this.wrapper.addEventListener('focusin', (event) => {
      // Ein Griff mit Fokus zeigt sich selbst; der zweite an derselben Zelle bliebe grundlos stehen.
      this.entered = event.target instanceof HTMLTextAreaElement ? cellOf(event.target) : null;
      this.paintHandles();
    });
    this.wrapper.addEventListener('focusout', (event) => {
      this.entered = null;
      if (!this.wrapper.contains(event.relatedTarget as Node | null)) this.releaseColumns();
      this.paintHandles();
    });
  }

  /** Zeigt den Griff an Zeile und Spalte der Zelle unter der Maus, sonst der mit dem Cursor. */
  private paintHandles(): void {
    const input = (this.hovered ?? this.entered)?.querySelector<HTMLElement>('.table-cell-input');
    for (const handle of this.table?.querySelectorAll<HTMLElement>('[data-kind]') ?? []) {
      const at = input?.dataset[handle.dataset['kind'] === 'row' ? 'row' : 'column'];
      handle.classList.toggle('is-near', at === handle.dataset['index']);
    }
  }

  /**
   * Hält in einer langen Tabelle die Spalten fest, solange man schreibt. Wächst eine mit jedem
   * Zeichen, ordnet der Browser jedes Mal alle Zeilen neu an, und das Tippen stockt.
   */
  private holdColumns(): void {
    const { table } = this;
    if (!table || rowCount(this.model) < LONG_TABLE) return;
    this.releaseColumns();
    const widths = (this.cells[0] ?? []).map((cell) => cell.getBoundingClientRect().width);
    const { width } = table.getBoundingClientRect();
    if (width === 0) return;
    const group = this.doc.createElement('colgroup');
    for (const each of widths) {
      const column = this.doc.createElement('col');
      column.style.width = `${each}px`;
      group.append(column);
    }
    table.prepend(group);
    table.style.width = `${width}px`;
    table.style.tableLayout = 'fixed';
  }

  /** Gibt den Spalten wieder die Breite, die ihr Inhalt braucht. */
  private releaseColumns(): void {
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    const { table } = this;
    if (!table?.style.tableLayout) return;
    table.querySelector('colgroup')?.remove();
    table.style.width = '';
    table.style.tableLayout = '';
  }

  /** Passt festgehaltene Spalten in der nächsten Schreibpause an. */
  private settleColumns(): void {
    if (!this.table?.style.tableLayout) return;
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.holdColumns(), SETTLE_MS);
  }

  private buildCell(row: number, column: number, text: string): HTMLTableCellElement {
    const cell = this.doc.createElement(row === 0 ? 'th' : 'td');
    cell.className = 'table-cell';
    cell.style.textAlign = this.model.align[column] ?? '';
    const wrapper = this.doc.createElement('div');
    wrapper.className = 'table-cell-wrapper';
    const display = this.doc.createElement('div');
    display.className = 'table-cell-display';
    markLongWord(display, this.contents.show(display, text));
    const input = this.doc.createElement('textarea');
    input.className = 'table-cell-input';
    input.rows = 1;
    input.hidden = true;
    input.value = toInputText(text);
    markLongWord(input, input.value);
    input.readOnly = !this.editable;
    // Zellen sind Prosa, wie der Editor; Quelltext-Ansicht und Namensfelder prüfen nichts.
    input.spellcheck = isSpellcheckEnabled(this.view.state);
    input.setAttribute(
      'aria-label',
      row === 0
        ? t('table.headerCell', { column: column + 1 })
        : t('table.cell', { row, column: column + 1 }),
    );
    input.dataset['row'] = String(row);
    input.dataset['column'] = String(column);
    input.addEventListener('input', (event) =>
      this.onInput(input, row, column, userEventOf((event as InputEvent).inputType)),
    );
    input.addEventListener('compositionstart', () => (this.composing = true));
    input.addEventListener('compositionend', () => {
      this.composing = false;
      this.onInput(input, row, column);
    });
    input.addEventListener('focus', () => {
      setCellField(this.view, {
        input,
        position: () => this.caretPosition(input),
        selection: () => this.selectionIn(input),
        resume: () => this.resumeCell(input, row, column),
      });
      if (!this.table?.style.tableLayout) this.holdColumns();
    });
    input.addEventListener('blur', () => {
      cell.classList.remove('is-editing');
      input.hidden = true;
      this.showCell(row, column);
    });
    wrapper.append(display, input);
    cell.append(wrapper);
    cell.addEventListener('click', (event) => {
      const target = event.target as Element;
      // Im Feld, in dem man schon schreibt, setzt der Browser den Cursor und markiert Text.
      if (target === input || target.closest(CONTROLS)) return;
      // Sonst lüde das Fenster das Ziel eines Wiki-Links als Adresse; Links öffnet `linkClicks`.
      if (target.closest('a:not(.external-link)')) event.preventDefault();
      this.focusCell(row, column, 'end');
    });

    if (row === 0) {
      cell.append(this.handle('column', column));
      // Hinter der letzten Spalte und der letzten Zeile hängen die Leisten am Rand an.
      if (column + 1 < columnCount(this.model)) {
        cell.append(this.addButton('column', column + 1, t('table.insertColumnRight')));
      }
      if (column === 0) {
        cell.append(
          this.addButton('column', 0, t('table.insertColumnLeft'), 'mod-before'),
          this.cornerButton(),
        );
      }
    } else if (column === 0) {
      cell.append(this.handle('row', row));
      if (row + 1 < rowCount(this.model)) {
        cell.append(this.addButton('row', row + 1, t('table.insertRowBelow')));
      }
      if (row === 1) cell.append(this.addButton('row', 1, t('table.insertRowAbove'), 'mod-before'));
    }
    return cell;
  }

  /** Zeigt den Text einer Zelle formatiert, sobald sie nicht mehr bearbeitet wird. */
  private showCell(row: number, column: number): void {
    const display = this.cells[row]?.[column]?.querySelector<HTMLElement>('.table-cell-display');
    const text = this.model.cells[row]?.[column];
    if (!display || text === undefined) return;
    if (display.dataset['source'] !== text || display.childNodes.length === 0) {
      markLongWord(display, this.contents.show(display, text));
    }
  }

  /**
   * Gleicht eine Tabelle derselben Form an den neuen Text an, ohne den Fokus zu stören. Nur Zellen,
   * die sich geändert haben: In einer langen Tabelle dauerte es sonst bei jedem Tastendruck.
   */
  private patch(before: TableModel): void {
    this.model.cells.forEach((cells, row) =>
      cells.forEach((text, column) => {
        const align = this.model.align[column] ?? null;
        const isSame = text === before.cells[row]?.[column];
        if (isSame && align === before.align[column]) return;
        const cell = this.cells[row]?.[column];
        const input = cell?.querySelector<HTMLTextAreaElement>('.table-cell-input');
        if (!cell || !input) return;
        cell.style.textAlign = align ?? '';
        if (!this.composing && toCellText(input.value) !== text) input.value = toInputText(text);
        markLongWord(input, input.value);
        if (!cell.classList.contains('is-editing')) this.showCell(row, column);
      }),
    );
  }

  private button(className: string, label: string, onClick: (event: MouseEvent) => void) {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = className;
    button.tabIndex = -1;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick(event);
    });
    return button;
  }

  /** Das Sichtbare an einem Griff: klein in der Mitte, die Trefferfläche ist der Knopf darum. */
  private grip(icon: string): HTMLElement {
    const grip = this.doc.createElement('span');
    grip.className = 'table-grip';
    const svg = this.icons?.createElement(this.doc, icon);
    if (svg) grip.append(svg);
    return grip;
  }

  private handle(kind: 'row' | 'column', index: number): HTMLButtonElement {
    const label =
      kind === 'column'
        ? t('table.editColumn', { column: index + 1 })
        : t('table.editRow', { row: index });
    const button = this.button(
      `table-${kind === 'column' ? 'col' : 'row'}-handle`,
      label,
      (event) => this.select(kind, index, event),
    );
    button.setAttribute('aria-haspopup', 'menu');
    button.dataset['kind'] = kind;
    button.dataset['index'] = String(index);
    button.append(this.grip(kind === 'column' ? 'grip-horizontal' : 'grip-vertical'));
    return button;
  }

  private addButton(
    kind: 'row' | 'column',
    at: number,
    label: string,
    extra = '',
  ): HTMLButtonElement {
    const button = this.button(
      `table-${kind === 'column' ? 'col' : 'row'}-btn ${extra}`.trim(),
      label,
      () => this.insert(kind, at, 1),
    );
    button.dataset['edge'] = kind;
    button.dataset['at'] = String(at);
    button.textContent = '+';
    return button;
  }

  /** Leiste über die ganze Länge rechts oder unten: Ein Klick hängt eine Spalte oder Zeile an. */
  private appendBar(kind: 'row' | 'column'): HTMLButtonElement {
    const isRow = kind === 'row';
    const button = this.button(
      `table-${isRow ? 'row' : 'col'}-btn mod-end`,
      t(isRow ? 'table.appendRow' : 'table.appendColumn'),
      () => this.insert(kind, isRow ? rowCount(this.model) : columnCount(this.model), 1),
    );
    button.textContent = '+';
    return button;
  }

  private cornerButton(): HTMLButtonElement {
    const button = this.button('table-corner-handle', t('table.edit'), () => this.selectAll());
    button.setAttribute('aria-haspopup', 'menu');
    button.append(this.grip('table'));
    return button;
  }

  private sourceButton(): HTMLButtonElement {
    const button = this.button('table-source-btn', t('table.editSource'), () => this.editSource());
    // Ohne Icons, etwa in einem Editor eines Plugins, steht das Wort da.
    button.append(this.icons?.createElement(this.doc, 'code-xml') ?? t('table.source'));
    return button;
  }

  private editSource(): void {
    const range = this.range();
    if (!range) return;
    this.view.dispatch({ selection: { anchor: range.from } });
    this.view.focus();
  }

  // --- Änderungen am Text ---

  /**
   * Schreibt ein neues Modell als kleinste Textänderung in den Editor. `false`, wenn sich der Text
   * nicht ändert, etwa beim Tausch zweier gleicher Zeilen.
   */
  private apply(next: TableModel, userEvent: string, focus: PendingFocus = null): boolean {
    const range = this.range();
    if (!range || !this.editable) return false;
    const old = this.view.state.sliceDoc(range.from, range.to);
    const text = withPrefix(serializeTable(next), range);
    if (text === old) {
      if (focus) this.focusPending(focus);
      this.paintSelection();
      return false;
    }
    let start = 0;
    while (start < old.length && start < text.length && old[start] === text[start]) start++;
    let oldEnd = old.length;
    let textEnd = text.length;
    while (oldEnd > start && textEnd > start && old[oldEnd - 1] === text[textEnd - 1]) {
      oldEnd--;
      textEnd--;
    }
    this.pendingFocus = focus;
    this.view.dispatch({
      changes: {
        from: range.from + start,
        to: range.from + oldEnd,
        insert: text.slice(start, textEnd),
      },
      // Nur Tippen fasst Rückgängig zusammen; jede andere Aktion nimmt es für sich zurück.
      ...(userEvent !== 'input.type' && { annotations: isolateHistory.of('full') }),
      userEvent,
    });
    this.pendingFocus = null;
    return true;
  }

  private onInput(
    input: HTMLTextAreaElement,
    row: number,
    column: number,
    userEvent = 'input.type',
  ): void {
    if (this.composing || !this.editable) return;
    this.settleColumns();
    this.apply(setCell(this.model, row, column, toCellText(input.value)), userEvent);
  }

  /** Setzt Text an den Cursor in einer Zelle, anstelle dessen, was dort markiert ist. */
  private insertText(input: HTMLTextAreaElement, text: string): void {
    if (!this.editable) return;
    input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
    const { row, column } = this.positionOf(input);
    this.onInput(input, row, column);
  }

  private insert(kind: 'row' | 'column', at: number, count: number): void {
    let next = this.model;
    for (let index = 0; index < count; index++) {
      next = kind === 'column' ? insertColumn(next, at) : insertRow(next, at);
    }
    this.selection = null;
    this.apply(
      next,
      'input.table',
      kind === 'column'
        ? { row: 0, column: at, caret: 'start' }
        : { row: at, column: 0, caret: 'start' },
    );
  }

  private offerUndo(message: string): void {
    this.view.plugin(tableUndoOffer)?.show(message);
  }

  private remove(target: TableTarget): void {
    const count = target.items.length;
    this.selection = null;
    const [first = 0] = target.items;
    this.last = target.kind === 'row' ? { row: first, column: 0 } : { row: 0, column: first };
    if (target.kind === 'row') {
      const next = deleteRows(this.model, target.items);
      if (this.apply(next, 'delete.table', 'root'))
        this.offerUndo(t('table.rowsDeleted', { count }));
      return;
    }
    const next = deleteColumns(this.model, target.items);
    if (!next) this.deleteTable();
    else if (this.apply(next, 'delete.table', 'root')) {
      this.offerUndo(t('table.columnsDeleted', { count }));
    }
  }

  private deleteTable(): void {
    const range = this.range();
    if (!range || !this.editable) return;
    const { doc } = this.view.state;
    // Die Zeilenschaltung danach geht mit, sonst bliebe eine Leerzeile stehen; stand die Tabelle
    // zwischen Leerzeilen, geht auch eine davon, sonst blieben zwei hintereinander.
    let to = range.to < doc.length ? range.to + 1 : range.to;
    const blankBefore = range.from === 0 || doc.lineAt(range.from - 1).text.trim() === '';
    const after = doc.lineAt(to);
    if (blankBefore && to < doc.length && after.text.trim() === '')
      to = Math.min(after.to + 1, doc.length);
    this.view.dispatch({
      changes: { from: range.from, to },
      selection: { anchor: range.from },
      userEvent: 'delete.table',
    });
    this.view.focus();
    this.offerUndo(t('table.tableDeleted'));
  }

  /** Leert ganze Zeilen; sie bleiben stehen und behalten ihre Markierung. */
  private clear(target: TableTarget): void {
    const items = new Set(target.items);
    const next = clearCells(this.model, (row, column) =>
      items.has(target.kind === 'row' ? row : column),
    );
    if (this.apply(next, 'delete.table')) {
      this.offerUndo(t('table.rowsCleared', { count: items.size }));
    }
  }

  /** Markiert danach die Kopie: Mit ihr geht es meist weiter. */
  private duplicate(target: TableTarget): void {
    const { kind, items } = target;
    const next = (kind === 'row' ? duplicateRows : duplicateColumns)(this.model, items);
    const first = items.at(-1)! + 1;
    this.selection = {
      kind,
      items: new Set(items.map((_, offset) => first + offset)),
      anchor: first,
    };
    this.apply(next, 'input.table', { handle: kind, index: first });
  }

  /** Alle um eine Stelle weiter, jede an der nächsten vorbei; Lücken dazwischen bleiben. */
  private moved({ kind, items }: TableTarget, delta: -1 | 1): TableModel {
    const move = kind === 'row' ? moveRow : moveColumn;
    const order = delta < 0 ? items : [...items].reverse();
    return order.reduce((model, index) => move(model, index, index + delta), this.model);
  }

  /** Zieht Zeilen oder Spalten zusammen in eine Lücke, siehe `moveRowsTo`. */
  private moveTo({ kind, items }: TableTarget, gap: number): void {
    const next = (kind === 'row' ? moveRowsTo : moveColumnsTo)(this.model, items, gap);
    const first = gap - items.filter((index) => index < gap).length;
    this.selection = {
      kind,
      items: new Set(span(first, first + items.length - 1)),
      anchor: first,
    };
    this.apply(next, 'input.table', { handle: kind, index: first });
  }

  private move(target: TableTarget, delta: -1 | 1): void {
    if (!canMove(this.model, target, delta)) return;
    const { kind } = target;
    const next = this.moved(target, delta);
    const items = target.items.map((index) => index + delta);
    this.selection = { kind, items: new Set(items), anchor: items[0]! };
    this.apply(next, 'input.table', { handle: kind, index: items[0]! });
  }

  /** Verschiebt Zeile oder Spalte der Zelle, in der man schreibt; der Cursor geht mit. */
  private moveFromCell(kind: 'row' | 'column', delta: -1 | 1, input: HTMLTextAreaElement): void {
    const { row, column } = this.positionOf(input);
    const target: TableTarget = { kind, items: [kind === 'row' ? row : column] };
    // Die Kopfzeile lässt sich nicht verschieben.
    if (!this.editable || (kind === 'row' && row === 0) || !canMove(this.model, target, delta)) {
      return;
    }
    this.apply(this.moved(target, delta), 'input.table', {
      row: kind === 'row' ? row + delta : row,
      column: kind === 'column' ? column + delta : column,
      caret: input.selectionStart,
    });
  }

  private align(target: TableTarget, align: TableAlign): void {
    this.apply(setAlign(this.model, target.items, align), 'input.table');
  }

  private sort(column: number, descending: boolean): void {
    this.apply(
      sortByColumn(this.model, column, {
        descending,
        compare: textComparer(),
        decimal: formatNumber(1.5).includes(',') ? ',' : '.',
        monthFirst: currentLanguage() === 'en',
        textOf: (cell) => visibleText(this.doc, cell),
      }),
      'input.table',
    );
  }

  private async copy(format: 'markdown' | 'tabs'): Promise<void> {
    const range = this.range();
    if (!range) return;
    const text =
      format === 'markdown'
        ? // Aus einem Zitat ohne dessen Zeichen.
          range.prefix === ''
          ? this.view.state.sliceDoc(range.from, range.to)
          : serializeTable(this.model)
        : this.tabSeparated(this.model);
    await this.writeClipboard(text, t('table.copied'));
  }

  private async copyRange(format: 'markdown' | 'tabs'): Promise<void> {
    const model = this.pickedModel();
    if (!model) return;
    const text = format === 'markdown' ? serializeTable(model) : this.tabSeparated(model);
    await this.writeClipboard(text, t('table.cellsCopied'));
  }

  private tabSeparated(model: TableModel): string {
    return toTabSeparated(model, (cell) => visibleText(this.doc, cell));
  }

  private async writeClipboard(text: string, message: string): Promise<void> {
    try {
      const clipboard = this.doc.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error(t('editorMenu.noClipboard'));
      await clipboard.writeText(text);
      showNotice(this.doc, message);
    } catch (error) {
      console.error('Tabelle nicht kopiert:', error);
      showNotice(this.doc, t('table.copyFailed'));
    }
  }

  // --- Zwischenablage ---

  /**
   * Strg+C, Strg+X und Strg+V für die Markierung. Am Fenster, weil der Browser sie dort meldet, wo
   * seine Textauswahl steht: Der Editor nähme sonst die Zeile, in der sein Cursor zuletzt war.
   */
  private readonly onClipboard = (event: ClipboardEvent): void => {
    const picked = this.picked();
    const active = this.doc.activeElement;
    if (!picked || !this.dom.contains(active) || this.focusedInput()) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.clipboardData) return;
    if (event.type === 'paste') {
      const start = { row: picked.rows[0]!, column: picked.columns[0]! };
      const { clipboardData } = event;
      const text = clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').trim();
      const block =
        parseClipboardTable(clipboardData, this.doc) ?? (text ? [[toCellText(text)]] : null);
      if (block) this.pasteBlock(start, block);
      return;
    }
    const model = this.pickedModel()!;
    event.clipboardData.setData('text/plain', this.tabSeparated(model));
    event.clipboardData.setData(MARKDOWN_TYPE, serializeTable(model));
    if (event.type === 'cut') this.removeSelected();
  };

  /** Einfügen in eine Zelle: Eine Tabelle füllt ab hier, anderer Text kommt an den Cursor. */
  private onPaste(event: ClipboardEvent): void {
    const input = this.focusedInput();
    const data = event.clipboardData;
    if (!input || !data || !this.editable) return;
    const block = parseClipboardTable(data, this.doc);
    const text = data.getData('text/plain').replace(/\r\n?/g, '\n');
    // Eine einzelne Zelle gehört in den Text, an dem man gerade schreibt.
    if (block?.length === 1 && block[0]!.length === 1) {
      this.insertText(input, toInputText(block[0]![0]!));
    } else if (block) this.pasteBlock(this.positionOf(input), block);
    // Umbrüche am Rand gehören meist zur kopierten Zeile, nicht zu ihrem Inhalt.
    else if (text.includes('\n')) this.insertText(input, text.replace(/^\n+|\n+$/g, ''));
    else return;
    event.preventDefault();
  }

  /** Schreibt einen Block ab einer Zelle und markiert ihn, damit man sieht, was dazukam. */
  private pasteBlock(start: CellPosition, block: readonly (readonly string[])[]): void {
    if (!this.editable) return;
    const next = pasteCells(this.model, start.row, start.column, block);
    const width = Math.max(...block.map((row) => row.length));
    this.selection = {
      kind: 'cells',
      anchor: start,
      head: { row: start.row + block.length - 1, column: start.column + width - 1 },
    };
    this.apply(next, 'input.paste', 'root');
  }

  // --- Markieren ---

  /** Markiert am Griff und öffnet dazu das Menü; Umschalt und Strg erweitern die Markierung. */
  private select(
    kind: 'row' | 'column',
    index: number,
    event: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  ): void {
    const handle = this.handleEl(kind, index);
    const toggles = handle !== null && this.pressedOpen === handle;
    this.pressedOpen = null;
    this.menu?.hide();
    const lines = this.lineSelection();
    const current = lines?.kind === kind ? lines : null;
    let items: Set<number>;
    let anchor = index;
    if (event.shiftKey && current) {
      anchor = current.anchor;
      items = new Set();
      for (let at = Math.min(anchor, index); at <= Math.max(anchor, index); at++) items.add(at);
    } else if ((event.ctrlKey || event.metaKey) && current) {
      items = new Set(current.items);
      if (!items.delete(index)) items.add(index);
    } else if (toggles && current?.items.size === 1 && current.items.has(index)) {
      items = new Set();
    } else items = new Set([index]);
    this.selection = items.size > 0 ? { kind, items, anchor } : null;
    this.paintSelection();
    if (this.selection && handle) this.openHandleMenu(handle);
  }

  private selectAll(): void {
    const handle = this.table?.querySelector<HTMLElement>('.table-corner-handle') ?? null;
    const toggles = handle !== null && this.pressedOpen === handle;
    this.pressedOpen = null;
    this.menu?.hide();
    this.selection = toggles
      ? null
      : { kind: 'column', items: new Set(this.model.align.keys()), anchor: 0 };
    this.paintSelection();
    if (this.selection && handle) this.openHandleMenu(handle);
  }

  /** Worauf ein Menü an dieser Zeile oder Spalte wirkt: die Markierung, wenn sie dazugehört. */
  private targetAt(kind: 'row' | 'column', index: number): TableTarget {
    const selection = this.selection;
    let marked: readonly number[] = [];
    if (selection?.kind === kind) marked = [...selection.items].sort((a, b) => a - b);
    else if (selection?.kind === 'cells') {
      marked = span(selection.anchor[kind], selection.head[kind]).filter(
        // Die Kopfzeile bleibt, wo sie ist, auch wenn das Rechteck sie berührt.
        (item) => kind === 'column' || item > 0,
      );
    }
    return { kind, items: marked.includes(index) ? marked : [index] };
  }

  private lineSelection(): LineSelection | null {
    return this.selection && this.selection.kind !== 'cells' ? this.selection : null;
  }

  private selectedTarget(): TableTarget | null {
    const selection = this.lineSelection();
    return selection && this.targetAt(selection.kind, [...selection.items][0]!);
  }

  private picked(): PickedCells | null {
    const selection = this.selection;
    if (!selection) return null;
    if (selection.kind === 'cells') {
      const { anchor, head } = selection;
      return { rows: span(anchor.row, head.row), columns: span(anchor.column, head.column) };
    }
    const items = [...selection.items].sort((a, b) => a - b);
    return selection.kind === 'row'
      ? { rows: items, columns: [...this.model.align.keys()] }
      : { rows: [...this.model.cells.keys()], columns: items };
  }

  private pickedModel(): TableModel | null {
    const picked = this.picked();
    return picked && pickCells(this.model, picked.rows, picked.columns);
  }

  /** Markiert ein Rechteck; die Zelle, in der man schrieb, gibt den Fokus ab. */
  private selectCells(anchor: CellPosition, head: CellPosition): void {
    this.selection = { kind: 'cells', anchor, head };
    this.dom.focus({ preventScroll: true });
    this.paintSelection();
  }

  /** Entf und Strg+X: Zeilen und Spalten verschwinden, ein Rechteck wird leer. */
  private removeSelected(): void {
    const target = this.selectedTarget();
    if (target) this.remove(target);
    else this.clearRange();
  }

  private clearRange(): void {
    const picked = this.picked();
    if (!picked) return;
    const { rows, columns } = picked;
    const next = clearCells(this.model, (r, c) => rows.includes(r) && columns.includes(c));
    if (this.apply(next, 'delete.table')) {
      this.offerUndo(t('table.cellsCleared', { count: rows.length * columns.length }));
    }
  }

  private clampSelection(): void {
    const selection = this.selection;
    if (!selection) return;
    if (selection.kind === 'cells') {
      const clamp = ({ row, column }: CellPosition): CellPosition => ({
        row: Math.min(row, rowCount(this.model) - 1),
        column: Math.min(column, columnCount(this.model) - 1),
      });
      this.selection = {
        kind: 'cells',
        anchor: clamp(selection.anchor),
        head: clamp(selection.head),
      };
      return;
    }
    const limit = selection.kind === 'row' ? rowCount(this.model) : columnCount(this.model);
    const items = new Set([...selection.items].filter((index) => index < limit));
    this.selection = items.size > 0 ? { ...selection, items } : null;
  }

  private paintSelection(): void {
    const selection = this.lineSelection();
    const picked = this.picked();
    this.hasPaintedSelection = picked !== null;
    this.watchOutside(picked !== null);
    this.cells.forEach((cells, row) => {
      const inRow = picked?.rows.includes(row) ?? false;
      cells.forEach((cell, column) =>
        cell.classList.toggle('is-selected', inRow && picked!.columns.includes(column)),
      );
    });
    this.table?.querySelectorAll<HTMLElement>('[data-kind]').forEach((handle) => {
      const index = Number(handle.dataset['index']);
      const on =
        selection !== null &&
        selection.kind === handle.dataset['kind'] &&
        selection.items.has(index);
      handle.classList.toggle('is-selected', on);
      handle.setAttribute('aria-pressed', String(on));
    });
  }

  private clearSelection(): void {
    this.selection = null;
    this.paintSelection();
  }

  /** Ein Klick neben Griffe und Menü hebt die Markierung auf; bis dahin gilt ihr Strg+C. */
  private watchOutside(on: boolean): void {
    // Am Fenster statt am Dokument: So läuft das hier, bevor das Menü sich selbst schließt.
    const view = this.doc.defaultView;
    const change = on ? view?.addEventListener : view?.removeEventListener;
    change?.call(view, 'pointerdown', this.onPointerDown as EventListener, true);
    for (const type of ['copy', 'cut', 'paste']) {
      change?.call(view, type, this.onClipboard as EventListener, true);
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Element | null;
    const handle = target?.closest(HANDLES);
    this.pressedOpen = null;
    if (handle && this.dom.contains(handle)) {
      if (this.menuHandle === handle) this.pressedOpen = handle;
      return;
    }
    if (target?.closest('.menu')) return;
    // Umschalt+Klick erweitert ein Rechteck, siehe `dragCells`.
    if (
      event.shiftKey &&
      this.selection?.kind === 'cells' &&
      target &&
      this.wrapper.contains(target)
    )
      return;
    // Ein Rechtsklick ins Markierte öffnet gleich das Menü dafür.
    const selected = target?.closest('.table-cell.is-selected');
    if (event.button === 2 && selected && this.dom.contains(selected)) return;
    this.menu?.hide();
    this.clearSelection();
  };

  // --- Maus ---

  private trackPointer(): void {
    this.wrapper.addEventListener('pointerdown', (event) => this.onPress(event));
    this.wrapper.addEventListener('mousedown', (event) => {
      // Sonst markierte der Browser beim Ziehen über Zellen deren Text oder zöge einen Link mit.
      const target = event.target as Element;
      if (event.button !== 0 || target.closest(CONTROLS)) return;
      if (target.closest('.table-cell-display')) event.preventDefault();
    });
    this.wrapper.addEventListener('pointermove', (event) => {
      if (!this.drag && event.buttons === 0) this.showEdge(this.edgeAt(event));
    });
    this.wrapper.addEventListener('pointerleave', () => {
      if (!this.drag) this.showEdge(null);
    });
  }

  private onPress(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.target as Element;
    // Das Plus bleibt bis zum Klick stehen, sonst träfe der, was darunter liegt.
    if (target.closest('[data-edge]')) return;
    this.showEdge(null);
    const handle = target.closest<HTMLElement>('[data-kind]');
    if (handle) {
      if (this.editable) this.dragLines(handle, event);
      return;
    }
    const input = target.closest('.table-cell')?.querySelector<HTMLElement>('.table-cell-input');
    if (input && !target.closest(CONTROLS)) this.dragCells(this.positionOf(input), event);
  }

  private startDrag(className: string, options: Omit<DragOptions, 'scrollers' | 'end'>): void {
    const view = this.doc.defaultView;
    if (!view) return;
    this.drag?.cancel();
    this.drag = trackDrag(view, {
      ...options,
      scrollers: [this.wrapper, this.view.scrollDOM],
      move: (point) => {
        const active = options.move(point);
        if (active) this.dom.classList.add(className);
        return active;
      },
      end: () => {
        this.drag = null;
        this.dom.classList.remove(className);
        this.showEdge(null);
      },
    });
  }

  /** Kanten der Zeilen oder Spalten im Fenster, siehe `table-geometry.ts`. */
  private edges(kind: 'row' | 'column'): number[] {
    if (kind === 'row') {
      const rects = [...(this.table?.rows ?? [])].map((row) => row.getBoundingClientRect());
      return [rects[0]?.top ?? 0, ...rects.map(({ bottom }) => bottom)];
    }
    const rects = (this.cells[0] ?? []).map((cell) => cell.getBoundingClientRect());
    return [rects[0]?.left ?? 0, ...rects.map(({ right }) => right)];
  }

  /** Ziehen am Griff sortiert um: seine Zeile oder Spalte, oder alle markierten zusammen. */
  private dragLines(handle: HTMLElement, event: PointerEvent): void {
    const kind = handle.dataset['kind'] as 'row' | 'column';
    const target = this.targetAt(kind, Number(handle.dataset['index']));
    const before = this.selection;
    const start = { x: event.clientX, y: event.clientY };
    let gap: number | null = null;
    this.startDrag('is-moving', {
      move: ({ x, y }) => {
        if (gap === null) {
          if (Math.hypot(x - start.x, y - start.y) < DRAG_THRESHOLD) return false;
          this.menu?.hide();
          this.selection = { kind, items: new Set(target.items), anchor: target.items[0]! };
          this.paintSelection();
        }
        // Über der Kopfzeile lässt sich keine Zeile ablegen.
        gap = Math.max(gapAt(this.edges(kind), kind === 'row' ? y : x), kind === 'row' ? 1 : 0);
        this.showLine(kind, gap);
        return true;
      },
      drop: () => this.moveTo(target, gap!),
      cancel: () => {
        this.selection = before;
        this.paintSelection();
      },
    });
  }

  /** Ziehen über Zellen markiert ein Rechteck; in der eigenen Zelle markiert es wie sonst Text. */
  private dragCells(cell: CellPosition, event: PointerEvent): void {
    const before = event.shiftKey ? this.rangeStart() : null;
    const anchor = before ?? cell;
    let active = false;
    this.startDrag('is-selecting', {
      ...(before && { start: { x: event.clientX, y: event.clientY } }),
      move: ({ x, y }) => {
        const head = { row: slotAt(this.edges('row'), y), column: slotAt(this.edges('column'), x) };
        if (!active && samePosition(anchor, head)) return false;
        active = true;
        this.selectCells(anchor, head);
        return true;
      },
      drop: () => undefined,
      cancel: () => this.clearSelection(),
    });
  }

  /** Woran Umschalt+Klick anknüpft: das Rechteck oder die Zelle, in der man schreibt. */
  private rangeStart(): CellPosition | null {
    return this.selection?.kind === 'cells' ? this.selection.anchor : this.focusedCell();
  }

  /** Die Kante unter der Maus, an der sich einfügen lässt. */
  private edgeAt(event: PointerEvent): InsertEdge | null {
    const target = event.target as Element;
    // Auf dem Plus bleibt die Linie, auch wo seine Fläche über die Reichweite hinausragt.
    if (target.closest('[data-edge].is-near')) return this.edge;
    const input = target.closest('.table-cell')?.querySelector<HTMLElement>('.table-cell-input');
    if (!input || !this.editable || target.closest('.table-corner-handle')) return null;
    const near = (kind: 'row' | 'column', reach: number): (InsertEdge & { far: number }) | null => {
      const edges = this.edges(kind);
      const position = kind === 'row' ? event.clientY : event.clientX;
      const at = gapAt(edges, position);
      const far = Math.abs(edges[at]! - position);
      // Über der Kopfzeile gibt es keine Zeile, hinter der letzten die Leiste.
      const isInside = at < edges.length - 1 && (kind === 'column' || at > 0);
      return isInside && far <= reach ? { kind, at, far } : null;
    };
    const handle = target.closest<HTMLElement>('[data-kind]')?.dataset['kind'];
    if (handle === 'row') return near('row', EDGE_REACH_AT_HANDLE);
    if (handle === 'column') {
      const first = near('column', EDGE_REACH_AT_START);
      return first?.at === 0 ? first : near('column', EDGE_REACH_AT_HANDLE);
    }
    const row = near('row', EDGE_REACH);
    const column = near('column', EDGE_REACH);
    return row && column ? (row.far < column.far ? row : column) : (row ?? column);
  }

  private showEdge(edge: InsertEdge | null): void {
    this.edge = edge;
    for (const button of this.table?.querySelectorAll<HTMLElement>('[data-edge]') ?? []) {
      const { edge: kind, at } = button.dataset;
      button.classList.toggle('is-near', kind === edge?.kind && at === String(edge?.at));
    }
    this.line.classList.toggle('is-shown', edge !== null);
    if (edge) this.showLine(edge.kind, edge.at);
  }

  /** Legt die Linie über die ganze Länge an eine Kante. */
  private showLine(kind: 'row' | 'column', at: number): void {
    const rect = this.table?.getBoundingClientRect();
    if (!rect) return;
    const origin = this.canvas.getBoundingClientRect();
    const position = this.edges(kind)[at] ?? 0;
    const isRow = kind === 'row';
    this.line.className = `table-line mod-${isRow ? 'row' : 'column'} is-shown`;
    this.line.style.left = `${(isRow ? rect.left : position) - origin.left}px`;
    this.line.style.top = `${(isRow ? position : rect.top) - origin.top}px`;
    this.line.style.width = isRow ? `${rect.width}px` : '';
    this.line.style.height = isRow ? '' : `${rect.height}px`;
  }

  // --- Menüs ---

  private readonly actions: TableMenuActions = {
    insert: (kind, at, count) => this.insert(kind, at, count),
    duplicate: (target) => this.duplicate(target),
    move: (target, delta) => this.move(target, delta),
    align: (target, align) => this.align(target, align),
    sort: (column, descending) => this.sort(column, descending),
    clear: (target) => this.clear(target),
    remove: (target) => this.remove(target),
    copy: (format) => void this.copy(format),
    editSource: () => this.editSource(),
    removeTable: () => this.deleteTable(),
    copyRange: (format) => void this.copyRange(format),
    clearRange: () => this.clearRange(),
  };

  private openMenu(menu: Menu, position: { x: number; y: number }, onHide: () => void): void {
    this.menu?.hide();
    this.menu = menu;
    menu.onHide(() => {
      if (this.menu === menu) this.menu = null;
      onHide();
    });
    menu.showAtPosition(position, this.doc);
  }

  /** Öffnet das Menü zur Markierung neben einem Griff, ohne die übrigen Griffe zu verdecken. */
  private openHandleMenu(handle: HTMLElement): void {
    const menu = new Menu(this.icons);
    const kind = handle.dataset['kind'];
    const target = this.selectedTarget();
    if (!kind) fillTableMenu(menu, this.actions);
    else if (target) fillTargetMenu(menu, this.model, target, this.actions);
    const rect = handle.getBoundingClientRect();
    const position =
      kind === 'column'
        ? { x: rect.left, y: rect.bottom + MENU_GAP }
        : { x: rect.right + MENU_GAP, y: rect.top };
    this.openMenu(menu, position, () => {
      this.menuHandle = null;
      // Von hier geht es mit der Tastatur weiter: Menü noch einmal, Entf oder Escape.
      handle.focus({ preventScroll: true });
    });
    this.menuHandle = handle;
  }

  private onContextMenu(event: MouseEvent): void {
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>(HANDLES);
    const cell = target.closest('.table-cell');
    if (!handle && !cell) return;
    // Ohne Schreibrecht bleibt nur, markierte Zellen zu kopieren.
    if (!this.editable && !cell?.classList.contains('is-selected')) return;
    event.preventDefault();
    event.stopPropagation();
    if (handle) this.openFromHandle(handle);
    else if (cell) this.openCellMenu(cell, { x: event.clientX, y: event.clientY });
  }

  /** Menütaste oder Rechtsklick am Griff: Eine Markierung, zu der er gehört, bleibt. */
  private openFromHandle(handle: HTMLElement): void {
    const { kind, index } = handle.dataset;
    if (kind !== 'row' && kind !== 'column') return this.selectAll();
    const lines = this.lineSelection();
    if (lines?.kind === kind && lines.items.has(Number(index))) {
      this.openHandleMenu(handle);
    } else this.select(kind, Number(index), { shiftKey: false, ctrlKey: false, metaKey: false });
  }

  /**
   * Menü in einer Zelle: dieselben Menüs wie an den Griffen von Zeile und Spalte, je als Untermenü.
   * In der Kopfzeile gibt es nur die Spalte, deren Menü geht direkt auf. In einem markierten
   * Rechteck steht davor, was mit dessen Zellen geht.
   */
  private openCellMenu(cell: Element, position: { x: number; y: number }): void {
    const data = cell.querySelector<HTMLElement>('.table-cell-input')?.dataset;
    if (!data) return;
    const row = Number(data['row']);
    const column = this.targetAt('column', Number(data['column']));
    const before = this.selection;
    const picked =
      before?.kind === 'cells' && cell.classList.contains('is-selected') ? this.picked() : null;
    const show = (selection: TableSelection | null) => {
      this.selection = selection;
      this.paintSelection();
    };
    // Solange ein Menü offen ist, zeigt die Markierung, worauf es wirkt.
    const filled = (menu: Menu, target: TableTarget) => {
      fillTargetMenu(menu, this.model, target, this.actions);
      const { kind, items } = target;
      return menu
        .onShow(() => show({ kind, items: new Set(items), anchor: items[0]! }))
        .onHide(() => show(before));
    };
    const menu = new Menu(this.icons);
    if (picked) {
      const count = picked.rows.length * picked.columns.length;
      fillRangeMenu(menu, count, this.editable, this.actions);
    }
    if (row === 0 && !picked) filled(menu, column);
    else if (this.editable) {
      const entry = (title: string, icon: string, target: TableTarget) =>
        menu.addItem({
          title,
          icon,
          submenu: filled(new Menu(this.icons), target),
          onClick: () => undefined,
        });
      if (row > 0) entry(t('table.row'), 'rows-2', this.targetAt('row', row));
      entry(t('table.column'), 'columns-2', column);
    }
    const input = this.focusedInput();
    const editing = input && {
      ...this.focusedCell()!,
      from: input.selectionStart,
      to: input.selectionEnd,
    };
    this.openMenu(menu, position, () => {
      if (!editing) return this.dom.focus({ preventScroll: true });
      this.focusCell(editing.row, editing.column);
      this.focusedInput()?.setSelectionRange(editing.from, editing.to);
    });
  }

  // --- Tastatur ---

  private focusedInput(): HTMLTextAreaElement | null {
    const active = this.doc.activeElement;
    return active instanceof HTMLTextAreaElement && this.dom.contains(active) ? active : null;
  }

  private positionOf(input: HTMLElement): CellPosition {
    return { row: Number(input.dataset['row']), column: Number(input.dataset['column']) };
  }

  private focusedCell(): CellPosition | null {
    const input = this.focusedInput();
    return input && this.positionOf(input);
  }

  private onKeyDown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      event.stopPropagation();
      if (key === 'y' || event.shiftKey) redo(this.view);
      else undo(this.view);
      return;
    }
    // Die Suche gehört dem Editor; er bekommt Tasten aus der Tabelle sonst nicht.
    if ((mod && !event.altKey && key === 'f') || key === 'f3') {
      if (runScopeHandlers(this.view, event, 'editor')) event.preventDefault();
      return;
    }
    const target = event.target as HTMLElement;
    if (target instanceof HTMLTextAreaElement) this.onCellKey(event, target);
    else if (this.selection?.kind === 'cells') this.onRangeKey(event, this.selection);
    else if (target === this.dom && !this.selection) {
      this.onRangeKey(event, { kind: 'cells', anchor: this.last, head: this.last });
    } else this.onHandleKey(event, target);
  }

  /** Alt+Pfeil verschiebt: hoch und runter die Zeile, links und rechts die Spalte. */
  private moveKey(event: KeyboardEvent): { kind: 'row' | 'column'; delta: -1 | 1 } | null {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
    switch (event.key) {
      case 'ArrowUp':
        return { kind: 'row', delta: -1 };
      case 'ArrowDown':
        return { kind: 'row', delta: 1 };
      case 'ArrowLeft':
        return { kind: 'column', delta: -1 };
      case 'ArrowRight':
        return { kind: 'column', delta: 1 };
      default:
        return null;
    }
  }

  private isMenuKey(event: KeyboardEvent): boolean {
    return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
  }

  private onCellKey(event: KeyboardEvent, input: HTMLTextAreaElement): void {
    if (event.isComposing) return;
    const move = this.moveKey(event);
    if (move) {
      event.preventDefault();
      this.moveFromCell(move.kind, move.delta, input);
      return;
    }
    const cell = input.closest('.table-cell');
    if (cell && this.isMenuKey(event) && this.editable) {
      event.preventDefault();
      const rect = cell.getBoundingClientRect();
      this.openCellMenu(cell, { x: rect.left, y: rect.bottom });
      return;
    }
    const { row, column } = this.positionOf(input);
    const rows = rowCount(this.model);
    const columns = columnCount(this.model);
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
    const atEnd =
      input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
    const go = (r: number, c: number, caret: Caret) => {
      event.preventDefault();
      this.focusCell(r, c, caret);
    };
    const mod = event.ctrlKey || event.metaKey;
    const step = ARROWS[event.key];
    if (step && event.shiftKey && !mod && !event.altKey) {
      if (this.extendFromCell(input, step)) event.preventDefault();
      return;
    }
    switch (event.key) {
      case 'Tab':
        return this.onTab(event, { row, column });
      case 'Enter': {
        event.preventDefault();
        if (event.shiftKey) return this.insertText(input, '\n');
        if (row + 1 < rows) this.focusCell(row + 1, column, 'end');
        else if (this.editable) {
          this.apply(insertRow(this.model, rows), 'input.table', {
            row: rows,
            column,
            caret: 'start',
          });
        }
        return;
      }
      case 'Escape':
        event.preventDefault();
        // Die Zelle bleibt markiert, damit man sieht, wo es mit der Tastatur weitergeht.
        this.selectCells({ row, column }, { row, column });
        return;
      case 'ArrowUp':
        if (mod) return this.focusHandle('column', column, event);
        if (!atStart) return;
        if (row === 0) return this.leave('before', event);
        return go(row - 1, column, 'end');
      case 'ArrowDown':
        if (mod || !atEnd) return;
        if (row + 1 >= rows) return this.leave('after', event);
        return go(row + 1, column, 'end');
      case 'ArrowLeft':
        if (mod) return row > 0 ? this.focusHandle('row', row, event) : undefined;
        if (!atStart) return;
        if (column > 0) return go(row, column - 1, 'end');
        if (row > 0) return go(row - 1, columns - 1, 'end');
        return;
      case 'ArrowRight':
        if (mod || !atEnd) return;
        if (column + 1 < columns) return go(row, column + 1, 'start');
        if (row + 1 < rows) return go(row + 1, 0, 'start');
        return;
    }
  }

  /** Tab geht zur nächsten Zelle, in der letzten mit einer neuen Zeile; Umschalt+Tab zurück. */
  private onTab(event: KeyboardEvent, { row, column }: CellPosition): void {
    const columns = columnCount(this.model);
    const index = row * columns + column + (event.shiftKey ? -1 : 1);
    const isBehind = index >= rowCount(this.model) * columns;
    if (index < 0 || (isBehind && !this.editable)) return;
    event.preventDefault();
    if (isBehind) this.insert('row', rowCount(this.model), 1);
    else {
      const caret = event.shiftKey ? 'end' : 'start';
      this.focusCell(Math.floor(index / columns), index % columns, caret);
    }
  }

  /** Eine Taste, die ein Zeichen schreibt; AltGr meldet Windows als Strg+Alt. */
  private isText(event: KeyboardEvent): boolean {
    const isShortcut = event.ctrlKey || event.metaKey || event.altKey;
    return (
      (event.key.length === 1 || event.key === 'Dead') &&
      (!isShortcut || event.getModifierState('AltGraph'))
    );
  }

  /** Die Zelle einen Schritt weiter; am Rand der Tabelle dieselbe. */
  private neighbor({ row, column }: CellPosition, step: CellPosition): CellPosition {
    return {
      row: Math.min(Math.max(row + step.row, 0), rowCount(this.model) - 1),
      column: Math.min(Math.max(column + step.column, 0), columnCount(this.model) - 1),
    };
  }

  /**
   * Umschalt+Pfeil markiert erst Text; ist er am Rand der Zelle angekommen, beginnt mit dem
   * nächsten Druck ein Rechteck.
   */
  private extendFromCell(input: HTMLTextAreaElement, step: CellPosition): boolean {
    const caret =
      input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd;
    const isForward = step.row + step.column > 0;
    if (caret !== (isForward ? input.value.length : 0)) return false;
    const from = this.positionOf(input);
    const to = this.neighbor(from, step);
    if (samePosition(from, to)) return false;
    this.selectCells(from, to);
    return true;
  }

  /** Tasten, solange Zellen markiert sind oder nur die Tabelle den Fokus hat. */
  private onRangeKey(event: KeyboardEvent, { anchor, head }: RangeSelection): void {
    const cell = this.cells[head.row]?.[head.column];
    if (cell && this.isMenuKey(event)) {
      event.preventDefault();
      const rect = cell.getBoundingClientRect();
      this.openCellMenu(cell, { x: rect.left, y: rect.bottom });
      return;
    }
    if (this.isText(event) && this.editable) {
      // Ohne `preventDefault`: Das Zeichen landet in der Zelle, die jetzt den Fokus hat.
      this.focusCell(anchor.row, anchor.column);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab') return this.onTab(event, anchor);
    const step = ARROWS[event.key];
    if (step && event.shiftKey) {
      event.preventDefault();
      const next = this.neighbor(head, step);
      this.selectCells(anchor, next);
      this.cells[next.row]?.[next.column]?.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
      });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.clearRange();
    } else if (step || ['Escape', 'Enter', 'F2'].includes(event.key)) {
      event.preventDefault();
      const { row, column } = step ? this.neighbor(anchor, step) : anchor;
      this.focusCell(row, column);
    }
  }

  private handleEl(kind: 'row' | 'column', index: number): HTMLElement | null {
    return this.table?.querySelector(`[data-kind="${kind}"][data-index="${index}"]`) ?? null;
  }

  private focusHandle(kind: 'row' | 'column', index: number, event: KeyboardEvent): void {
    event.preventDefault();
    this.handleEl(kind, index)?.focus();
  }

  private onHandleKey(event: KeyboardEvent, target: HTMLElement): void {
    const kind = target.dataset['kind'] as 'row' | 'column' | undefined;
    const index = Number(target.dataset['index']);
    if (event.key === 'Escape') {
      event.preventDefault();
      this.clearSelection();
      if (kind) this.last = { row: kind === 'row' ? index : 0, column: kind === 'row' ? 0 : index };
      this.dom.focus({ preventScroll: true });
      return;
    }
    const selected = this.selectedTarget();
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected) {
      event.preventDefault();
      this.remove(selected);
      return;
    }
    const handle = target.closest<HTMLElement>(HANDLES);
    if (handle && this.isMenuKey(event)) {
      event.preventDefault();
      this.openFromHandle(handle);
      return;
    }
    if (handle && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (kind && (event.shiftKey || event.ctrlKey || event.metaKey)) {
        this.select(kind, index, event);
      } else this.openFromHandle(handle);
      return;
    }
    if (!kind) return;
    const move = this.moveKey(event);
    if (move) {
      event.preventDefault();
      if (move.kind === kind) this.move(this.targetAt(kind, index), move.delta);
      return;
    }
    const forward = kind === 'column' ? 'ArrowRight' : 'ArrowDown';
    const back = kind === 'column' ? 'ArrowLeft' : 'ArrowUp';
    const limit = kind === 'column' ? columnCount(this.model) - 1 : rowCount(this.model) - 1;
    const min = kind === 'column' ? 0 : 1;
    if (event.key === forward) this.focusHandle(kind, Math.min(index + 1, limit), event);
    else if (event.key === back) this.focusHandle(kind, Math.max(index - 1, min), event);
    else if (event.key === 'ArrowDown' && kind === 'column') {
      event.preventDefault();
      this.focusCell(0, index, 'end');
    } else if (event.key === 'ArrowRight' && kind === 'row') {
      event.preventDefault();
      this.focusCell(index, 0, 'end');
    }
  }

  /** Verlässt die Tabelle mit dem Cursor in die Zeile davor oder danach. */
  private leave(side: 'before' | 'after', event: KeyboardEvent): void {
    event.preventDefault();
    const range = this.range();
    if (!range) return;
    const { doc } = this.view.state;
    let anchor: number;
    if (side === 'before') {
      if (range.from > 0) anchor = range.from - 1;
      else {
        this.view.dispatch({ changes: { from: 0, insert: '\n' }, selection: { anchor: 0 } });
        this.view.focus();
        return;
      }
    } else if (range.to < doc.length) anchor = range.to + 1;
    else {
      this.view.dispatch({
        changes: { from: doc.length, insert: '\n' },
        selection: { anchor: doc.length + 1 },
      });
      this.view.focus();
      return;
    }
    this.view.dispatch({ selection: { anchor }, scrollIntoView: true });
    this.view.focus();
  }
}
