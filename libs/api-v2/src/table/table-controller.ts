import { redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { formatNumber, t, textComparer } from '@mycel/i18n';
import { isSpellcheckEnabled } from '@mycel/markdown';
import type { IconRegistry } from '../icons/icon-registry';
import { Menu } from '../menu/menu';
import { showNotice } from '../notice/notice';
import { renderCell, visibleText } from './table-cell-text';
import {
  canMove,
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
  moveRow,
  parseTable,
  rowCount,
  serializeTable,
  setAlign,
  setCell,
  sortByColumn,
  toCellText,
  toTabSeparated,
  type TableAlign,
  type TableModel,
} from './table-model';
import { tableUndoOffer } from './table-undo-offer';

/** Was in einer Tabelle markiert ist: ganze Zeilen oder ganze Spalten. */
interface TableSelection {
  readonly kind: 'row' | 'column';
  readonly items: ReadonlySet<number>;
  /** Letzter einzeln angeklickter Griff; von dort reicht Umschalt+Klick einen Bereich auf. */
  readonly anchor: number;
}

/** Stelle des Cursors in einer Zelle; eine Zahl zählt die Zeichen davor. */
type Caret = 'start' | 'end' | number;

/** Wohin der Fokus nach einer Änderung kommt, wenn die Tabelle neu aufgebaut wurde. */
type PendingFocus =
  | { row: number; column: number; caret: Caret }
  | { handle: 'row' | 'column'; index: number }
  | 'root'
  | null;

/** Abstand zwischen einem Griff und seinem Menü. */
const MENU_GAP = 4;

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

/** Stelle einer Tabelle im Dokument: ganze Zeilen vom Kopf bis zur letzten Zeile. */
export interface TableRange {
  readonly from: number;
  readonly to: number;
}

/**
 * Die Oberfläche einer Tabelle in der Live Preview (Bauplan 5, P4): Zellen zum Bearbeiten,
 * Griffe, die ganze Zeilen und Spalten markieren und dazu ein Menü öffnen, und Plus-Knöpfe zum
 * Ergänzen. Reines DOM; Quelle der Wahrheit bleibt der Text im Editor, jede Änderung geht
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
  private table: HTMLTableElement | null = null;
  private cells: HTMLTableCellElement[][] = [];
  private model: TableModel;
  private selection: TableSelection | null = null;
  private menu: Menu | null = null;
  /** Griff, dessen Menü offen ist, und der, auf den man bei offenem Menü gedrückt hat. */
  private menuHandle: Element | null = null;
  private pressedOpen: Element | null = null;
  private composing = false;
  /** Zelle unter der Maus und Zelle mit dem Cursor: An ihrer Zeile und Spalte steht der Griff. */
  private hovered: Element | null = null;
  private entered: Element | null = null;
  private pendingFocus: PendingFocus = null;
  private readonly doc: Document;

  constructor(
    private view: EditorView,
    source: string,
    private readonly icons?: IconRegistry,
  ) {
    this.doc = view.dom.ownerDocument;
    this.model = parseTable(source) ?? { cells: [['']], align: [null] };
    this.dom = this.doc.createElement('div');
    this.dom.className = 'cm-embed-block cm-table-widget';
    this.dom.tabIndex = -1;
    this.wrapper = this.doc.createElement('div');
    this.wrapper.className = 'table-wrapper';
    this.frame = this.doc.createElement('div');
    this.frame.className = 'table-frame';
    this.frame.append(this.wrapper, this.sourceButton());
    this.dom.append(this.frame);
    this.dom.addEventListener('keydown', (event) => this.onKeyDown(event));
    this.dom.addEventListener('contextmenu', (event) => this.onContextMenu(event));
    this.trackCell();
    this.build();
  }

  // --- Verbindung zum Editor ---

  /** Legt die Rechtschreibprüfung der Zellen um, wenn der Schalter des Editors wechselt. */
  setSpellcheck(enabled: boolean): void {
    for (const input of this.dom.querySelectorAll<HTMLTextAreaElement>('.table-cell-input')) {
      input.spellcheck = enabled;
    }
  }

  /** Neuer Stand des Textes: Zellen angleichen, bei geänderter Form neu aufbauen. */
  update(source: string, view: EditorView): void {
    this.view = view;
    const next = parseTable(source);
    if (!next) return;
    const sameShape =
      next.cells.length === this.model.cells.length &&
      next.align.length === this.model.align.length;
    // Ein offenes Menü meint Zeilen und Spalten von vorhin.
    this.menu?.hide();
    const focused = this.focusedCell();
    this.model = next;
    this.clampSelection();
    if (sameShape) this.patch();
    else this.build();
    const target = this.pendingFocus;
    this.pendingFocus = null;
    if (target) this.focusPending(target);
    else if (focused && !sameShape) this.focusCell(focused.row, focused.column, 'end');
    this.paintSelection();
  }

  destroy(): void {
    this.menu?.hide();
    this.watchOutside(false);
  }

  /** Die Stelle im Dokument; `null`, wenn die Tabelle nicht mehr im Text steht. */
  range(): TableRange | null {
    let pos: number;
    try {
      pos = this.view.posAtDOM(this.dom);
    } catch {
      return null;
    }
    const { state } = this.view;
    for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
      if (node.name === 'Table' && state.doc.lineAt(node.from).from === pos) {
        return { from: pos, to: state.doc.lineAt(node.to).to };
      }
    }
    return null;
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
    cell.classList.add('is-editing');
    input.hidden = false;
    input.focus({ preventScroll: false });
    const at = caret === 'start' ? 0 : caret === 'end' ? input.value.length : caret;
    input.setSelectionRange(at, at);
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
    this.wrapper.prepend(table);
    this.dom.classList.toggle('is-readonly', !this.editable);
    this.hovered = null;
    this.entered = null;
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
    this.wrapper.addEventListener('focusout', () => {
      this.entered = null;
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

  private buildCell(row: number, column: number, text: string): HTMLTableCellElement {
    const cell = this.doc.createElement(row === 0 ? 'th' : 'td');
    cell.className = 'table-cell';
    cell.style.textAlign = this.model.align[column] ?? '';
    const wrapper = this.doc.createElement('div');
    wrapper.className = 'table-cell-wrapper';
    const display = this.doc.createElement('div');
    display.className = 'table-cell-display';
    display.dataset['source'] = text;
    renderCell(display, text);
    markLongWord(display, display.textContent);
    const input = this.doc.createElement('textarea');
    input.className = 'table-cell-input';
    input.rows = 1;
    input.hidden = true;
    input.value = text;
    markLongWord(input, text);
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
    input.addEventListener('input', () => this.onInput(input, row, column));
    input.addEventListener('compositionstart', () => (this.composing = true));
    input.addEventListener('compositionend', () => {
      this.composing = false;
      this.onInput(input, row, column);
    });
    input.addEventListener('blur', () => {
      cell.classList.remove('is-editing');
      input.hidden = true;
      this.showCell(row, column);
    });
    wrapper.append(display, input);
    cell.append(wrapper);
    cell.addEventListener('click', (event) => {
      if ((event.target as Element).closest('button')) return;
      this.focusCell(row, column, 'end');
    });

    if (row === 0) {
      cell.append(
        this.handle('column', column),
        this.addButton('column', column + 1, t('table.insertColumnRight')),
      );
      if (column === 0) {
        cell.append(
          this.addButton('column', 0, t('table.insertColumnLeft'), 'mod-before'),
          this.cornerButton(),
        );
      }
    } else if (column === 0) {
      cell.append(
        this.handle('row', row),
        this.addButton('row', row + 1, t('table.insertRowBelow')),
      );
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
      display.dataset['source'] = text;
      renderCell(display, text);
      markLongWord(display, display.textContent);
    }
  }

  /** Gleicht eine Tabelle derselben Form an den neuen Text an, ohne den Fokus zu stören. */
  private patch(): void {
    this.model.cells.forEach((cells, row) =>
      cells.forEach((text, column) => {
        const cell = this.cells[row]?.[column];
        const input = cell?.querySelector<HTMLTextAreaElement>('.table-cell-input');
        if (!cell || !input) return;
        cell.style.textAlign = this.model.align[column] ?? '';
        if (!this.composing && toCellText(input.value) !== text) input.value = text;
        markLongWord(input, text);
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
    const text = serializeTable(next);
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
      userEvent,
    });
    this.pendingFocus = null;
    return true;
  }

  private onInput(input: HTMLTextAreaElement, row: number, column: number): void {
    if (this.composing || !this.editable) return;
    if (input.value.includes('\n')) {
      const caret = input.selectionStart;
      input.value = input.value.replace(/\s*\n\s*/g, ' ');
      input.setSelectionRange(caret, caret);
    }
    this.apply(setCell(this.model, row, column, toCellText(input.value)), 'input.type');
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
    const row = Number(input.dataset['row']);
    const column = Number(input.dataset['column']);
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
        ? this.view.state.sliceDoc(range.from, range.to)
        : toTabSeparated(this.model, (cell) => visibleText(this.doc, cell));
    try {
      const clipboard = this.doc.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error(t('editorMenu.noClipboard'));
      await clipboard.writeText(text);
      showNotice(this.doc, t('table.copied'));
    } catch (error) {
      console.error('Tabelle nicht kopiert:', error);
      showNotice(this.doc, t('table.copyFailed'));
    }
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
    const current = this.selection?.kind === kind ? this.selection : null;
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
    const items =
      selection?.kind === kind && selection.items.has(index) ? [...selection.items] : [index];
    return { kind, items: items.sort((a, b) => a - b) };
  }

  private selectedTarget(): TableTarget | null {
    const selection = this.selection;
    return selection && this.targetAt(selection.kind, [...selection.items][0]!);
  }

  private clampSelection(): void {
    const selection = this.selection;
    if (!selection) return;
    const limit = selection.kind === 'row' ? rowCount(this.model) : columnCount(this.model);
    const items = new Set([...selection.items].filter((index) => index < limit));
    this.selection = items.size > 0 ? { ...selection, items } : null;
  }

  private paintSelection(): void {
    const selection = this.selection;
    this.watchOutside(selection !== null);
    this.cells.forEach((cells, row) =>
      cells.forEach((cell, column) => {
        const on =
          selection !== null &&
          (selection.kind === 'column' ? selection.items.has(column) : selection.items.has(row));
        cell.classList.toggle('is-selected', on);
      }),
    );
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

  /** Ein Klick neben Griffe und Menü hebt die Markierung auf. */
  private watchOutside(on: boolean): void {
    // Am Fenster statt am Dokument: So läuft das hier, bevor das Menü sich selbst schließt.
    const view = this.doc.defaultView;
    if (on) view?.addEventListener('pointerdown', this.onPointerDown, true);
    else view?.removeEventListener('pointerdown', this.onPointerDown, true);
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
    // Ein Rechtsklick ins Markierte öffnet gleich das Menü dafür.
    const selected = target?.closest('.table-cell.is-selected');
    if (event.button === 2 && selected && this.dom.contains(selected)) return;
    this.menu?.hide();
    this.clearSelection();
  };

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
    if (!this.editable) return;
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>(HANDLES);
    const cell = target.closest('.table-cell');
    if (!handle && !cell) return;
    event.preventDefault();
    event.stopPropagation();
    if (handle) this.openFromHandle(handle);
    else if (cell) this.openCellMenu(cell, { x: event.clientX, y: event.clientY });
  }

  /** Menütaste oder Rechtsklick am Griff: Eine Markierung, zu der er gehört, bleibt. */
  private openFromHandle(handle: HTMLElement): void {
    const { kind, index } = handle.dataset;
    if (kind !== 'row' && kind !== 'column') return this.selectAll();
    if (this.selection?.kind === kind && this.selection.items.has(Number(index))) {
      this.openHandleMenu(handle);
    } else this.select(kind, Number(index), { shiftKey: false, ctrlKey: false, metaKey: false });
  }

  /**
   * Menü in einer Zelle: dieselben Menüs wie an den Griffen von Zeile und Spalte, je als Untermenü.
   * In der Kopfzeile gibt es nur die Spalte, deren Menü geht direkt auf.
   */
  private openCellMenu(cell: Element, position: { x: number; y: number }): void {
    const data = cell.querySelector<HTMLElement>('.table-cell-input')?.dataset;
    if (!data) return;
    const row = Number(data['row']);
    const column = this.targetAt('column', Number(data['column']));
    const before = this.selection;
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
    if (row === 0) filled(menu, column);
    else {
      const entry = (title: string, icon: string, target: TableTarget) =>
        menu.addItem({
          title,
          icon,
          submenu: filled(new Menu(this.icons), target),
          onClick: () => undefined,
        });
      entry(t('table.row'), 'rows-2', this.targetAt('row', row));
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

  private focusedCell(): { row: number; column: number } | null {
    const input = this.focusedInput();
    return input && { row: Number(input.dataset['row']), column: Number(input.dataset['column']) };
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
    const target = event.target as HTMLElement;
    if (target instanceof HTMLTextAreaElement) this.onCellKey(event, target);
    else this.onHandleKey(event, target);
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
    const row = Number(input.dataset['row']);
    const column = Number(input.dataset['column']);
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
    switch (event.key) {
      case 'Tab': {
        const index = row * columns + column + (event.shiftKey ? -1 : 1);
        if (index < 0) return;
        if (index >= rows * columns) {
          if (!this.editable) return;
          event.preventDefault();
          this.insert('row', rows, 1);
          return;
        }
        return go(Math.floor(index / columns), index % columns, event.shiftKey ? 'end' : 'start');
      }
      case 'Enter': {
        event.preventDefault();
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
        this.dom.focus({ preventScroll: true });
        return;
      case 'ArrowUp':
        if (mod) return this.focusHandle('column', column, event);
        if (!atStart || event.shiftKey) return;
        if (row === 0) return this.leave('before', event);
        return go(row - 1, column, 'end');
      case 'ArrowDown':
        if (mod || !atEnd || event.shiftKey) return;
        if (row + 1 >= rows) return this.leave('after', event);
        return go(row + 1, column, 'end');
      case 'ArrowLeft':
        if (mod) return row > 0 ? this.focusHandle('row', row, event) : undefined;
        if (!atStart || event.shiftKey) return;
        if (column > 0) return go(row, column - 1, 'end');
        if (row > 0) return go(row - 1, columns - 1, 'end');
        return;
      case 'ArrowRight':
        if (mod || !atEnd || event.shiftKey) return;
        if (column + 1 < columns) return go(row, column + 1, 'start');
        if (row + 1 < rows) return go(row + 1, 0, 'start');
        return;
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
