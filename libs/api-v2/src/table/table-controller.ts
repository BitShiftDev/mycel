import { redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { t } from '@mycel/i18n';
import { isSpellcheckEnabled, MarkdownDocument } from '@mycel/markdown';
import type { IconRegistry } from '../icons/icon-registry';
import {
  columnCount,
  deleteColumns,
  deleteRows,
  insertColumn,
  insertRow,
  moveColumn,
  moveRow,
  parseTable,
  rowCount,
  serializeTable,
  setAlign,
  setCell,
  toCellText,
  type TableAlign,
  type TableModel,
} from './table-model';

/** Was in einer Tabelle markiert ist: ganze Zeilen oder ganze Spalten. */
interface TableSelection {
  readonly kind: 'row' | 'column';
  readonly items: ReadonlySet<number>;
  /** Letzter einzeln angeklickter Griff; von dort reicht Umschalt+Klick einen Bereich auf. */
  readonly anchor: number;
}

type Caret = 'start' | 'end';

/** Wohin der Fokus nach einer Änderung kommt, wenn die Tabelle neu aufgebaut wurde. */
type PendingFocus = { row: number; column: number; caret: Caret } | 'root' | null;

/** Wie lange der Hinweis mit „Rückgängig“ nach dem Löschen steht. */
const STATUS_MS = 8000;

const ALIGNMENTS: readonly { align: TableAlign; label: string }[] = [
  { align: 'left', label: t('table.alignLeft') },
  { align: 'center', label: t('table.alignCenter') },
  { align: 'right', label: t('table.alignRight') },
];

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

/** Zelleninhalt als Markdown darstellen, soweit es Fließtext ist; sonst als reiner Text. */
function renderCell(target: HTMLElement, text: string): void {
  target.replaceChildren();
  if (text === '') return;
  const parsed = MarkdownDocument.parse(text);
  const section = parsed.sections[0];
  if (parsed.sections.length === 1 && section?.type === 'paragraph') {
    const paragraph = parsed.render(section, {
      document: target.ownerDocument,
      docId: 'table-cell',
    }).firstElementChild;
    if (paragraph?.tagName === 'P') {
      target.append(...Array.from(paragraph.childNodes));
      return;
    }
  }
  target.textContent = text;
}

/** Stelle einer Tabelle im Dokument: ganze Zeilen vom Kopf bis zur letzten Zeile. */
export interface TableRange {
  readonly from: number;
  readonly to: number;
}

/**
 * Die Oberfläche einer Tabelle in der Live Preview (Bauplan 5, P4): Zellen zum Bearbeiten,
 * Griffe zum Markieren ganzer Zeilen und Spalten, Plus-Knöpfe zum Ergänzen und eine Leiste für
 * das Markierte. Reines DOM; Quelle der Wahrheit bleibt der Text im Editor, jede Änderung geht
 * als Editor-Änderung durch (Rückgängig, Speichern).
 *
 * In Ruhe sieht die Tabelle aus wie Text; Griffe und Knöpfe erscheinen, solange die Maus über ihr
 * steht oder der Fokus in ihr ist. Ob sie zu sehen sind, entscheidet allein `table-editor.css`.
 *
 * Bewusst anders als im Vorbild: Die Griffe sind per Tastatur erreichbar (Strg+Pfeil aus einer
 * Zelle), Löschen geschieht sofort und bietet „Rückgängig“ an.
 */
export class TableController {
  readonly dom: HTMLElement;
  /** So breit wie die Tabelle; der Knopf für den Quelltext sitzt daran und scrollt nicht mit. */
  private readonly frame: HTMLElement;
  private readonly wrapper: HTMLElement;
  private readonly toolbar: HTMLElement;
  private table: HTMLTableElement | null = null;
  private cells: HTMLTableCellElement[][] = [];
  private model: TableModel;
  private selection: TableSelection | null = null;
  private status: string | null = null;
  private statusTimer: number | undefined;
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
    this.toolbar = this.doc.createElement('div');
    this.toolbar.className = 'table-toolbar';
    this.toolbar.setAttribute('role', 'toolbar');
    this.toolbar.setAttribute('aria-label', t('table.edit'));
    this.toolbar.hidden = true;
    this.frame.append(this.wrapper, this.sourceButton());
    this.dom.append(this.frame, this.toolbar);
    this.dom.addEventListener('keydown', (event) => this.onKeyDown(event));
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
    const focused = this.focusedCell();
    this.model = next;
    this.clampSelection();
    if (sameShape) this.patch();
    else this.build();
    const target = this.pendingFocus;
    this.pendingFocus = null;
    if (target === 'root') this.dom.focus({ preventScroll: true });
    else if (target) this.focusCell(target.row, target.column, target.caret);
    else if (focused && !sameShape) this.focusCell(focused.row, focused.column, 'end');
    this.paintSelection();
    this.renderToolbar();
  }

  destroy(): void {
    this.doc.defaultView?.clearTimeout(this.statusTimer);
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
    const at = caret === 'start' ? 0 : input.value.length;
    input.setSelectionRange(at, at);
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
        ? t('table.selectColumn', { column: index + 1 })
        : t('table.selectRow', { row: index });
    const button = this.button(
      `table-${kind === 'column' ? 'col' : 'row'}-handle`,
      label,
      (event) => this.select(kind, index, event),
    );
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
    const button = this.button('table-corner-handle', t('table.selectAll'), () => {
      const all = new Set(this.model.align.map((_, index) => index));
      this.selection = { kind: 'column', items: all, anchor: 0 };
      this.afterSelectionChange();
    });
    button.append(this.grip('table'));
    return button;
  }

  private sourceButton(): HTMLButtonElement {
    const button = this.button('table-source-btn', t('table.editSource'), () => {
      const range = this.range();
      if (!range) return;
      this.view.dispatch({ selection: { anchor: range.from } });
      this.view.focus();
    });
    // Ohne Icons, etwa in einem Editor eines Plugins, steht das Wort da.
    button.append(this.icons?.createElement(this.doc, 'code-xml') ?? t('table.source'));
    return button;
  }

  // --- Änderungen am Text ---

  /** Schreibt ein neues Modell als kleinste Textänderung in den Editor. */
  private apply(next: TableModel, userEvent: string, focus: PendingFocus = null): void {
    const range = this.range();
    if (!range || !this.editable) return;
    const old = this.view.state.sliceDoc(range.from, range.to);
    const text = serializeTable(next);
    if (text === old) return;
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
  }

  private onInput(input: HTMLTextAreaElement, row: number, column: number): void {
    if (this.composing || !this.editable) return;
    if (input.value.includes('\n')) {
      const caret = input.selectionStart;
      input.value = input.value.replace(/\s*\n\s*/g, ' ');
      input.setSelectionRange(caret, caret);
    }
    this.clearStatus();
    this.apply(setCell(this.model, row, column, toCellText(input.value)), 'input.type');
  }

  private insert(kind: 'row' | 'column', at: number, count: number): void {
    let next = this.model;
    for (let index = 0; index < count; index++) {
      next = kind === 'column' ? insertColumn(next, at) : insertRow(next, at);
    }
    this.selection = null;
    this.clearStatus();
    this.apply(
      next,
      'input.table',
      kind === 'column'
        ? { row: 0, column: at, caret: 'start' }
        : { row: at, column: 0, caret: 'start' },
    );
  }

  private deleteSelected(): void {
    const selection = this.selection;
    if (!selection) return;
    const count = selection.items.size;
    this.selection = null;
    if (selection.kind === 'row') {
      this.setStatus(t('table.rowsDeleted', { count }));
      this.apply(deleteRows(this.model, selection.items), 'delete.table', 'root');
      return;
    }
    const next = deleteColumns(this.model, selection.items);
    if (next) {
      this.setStatus(t('table.columnsDeleted', { count }));
      this.apply(next, 'delete.table', 'root');
    } else this.deleteTable();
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
  }

  private moveSelected(delta: -1 | 1): void {
    const selection = this.selection;
    if (!selection || selection.items.size !== 1) return;
    const from = [...selection.items][0]!;
    const to = from + delta;
    const next =
      selection.kind === 'row' ? moveRow(this.model, from, to) : moveColumn(this.model, from, to);
    if (next === this.model) return;
    this.selection = { kind: selection.kind, items: new Set([to]), anchor: to };
    this.apply(next, 'input.table');
  }

  private alignSelected(align: TableAlign): void {
    const selection = this.selection;
    if (selection?.kind !== 'column') return;
    this.apply(setAlign(this.model, selection.items, align), 'input.table');
  }

  // --- Markieren ---

  private select(kind: 'row' | 'column', index: number, event: MouseEvent): void {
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
    } else if (current?.items.size === 1 && current.items.has(index)) {
      items = new Set();
    } else items = new Set([index]);
    this.selection = items.size > 0 ? { kind, items, anchor } : null;
    this.afterSelectionChange();
  }

  private clampSelection(): void {
    const selection = this.selection;
    if (!selection) return;
    const limit = selection.kind === 'row' ? rowCount(this.model) : columnCount(this.model);
    const items = new Set([...selection.items].filter((index) => index < limit));
    this.selection = items.size > 0 ? { ...selection, items } : null;
  }

  private afterSelectionChange(): void {
    this.clearStatus();
    this.paintSelection();
    this.renderToolbar();
  }

  private paintSelection(): void {
    const selection = this.selection;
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

  // --- Leiste ---

  private setStatus(text: string): void {
    this.status = text;
    this.doc.defaultView?.clearTimeout(this.statusTimer);
    this.statusTimer = this.doc.defaultView?.setTimeout(() => this.clearStatus(), STATUS_MS);
  }

  private clearStatus(): void {
    if (this.status === null) return;
    this.status = null;
    this.doc.defaultView?.clearTimeout(this.statusTimer);
    this.renderToolbar();
  }

  private toolbarButton(label: string, onClick: () => void, className = ''): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = `table-toolbar-button ${className}`.trim();
    button.textContent = label;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      onClick();
    });
    return button;
  }

  private renderToolbar(): void {
    const selection = this.selection;
    const toolbar = this.toolbar;
    toolbar.replaceChildren();
    toolbar.toggleAttribute('hidden', !selection && this.status === null);
    if (this.status !== null && !selection) {
      const text = this.doc.createElement('span');
      text.className = 'table-toolbar-label';
      text.setAttribute('role', 'status');
      text.textContent = this.status;
      toolbar.append(
        text,
        this.toolbarButton(t('common.undo'), () => {
          undo(this.view);
          this.clearStatus();
        }),
      );
      return;
    }
    if (!selection) return;
    const count = selection.items.size;
    const wholeTable = selection.kind === 'column' && count === columnCount(this.model);
    const label = this.doc.createElement('span');
    label.className = 'table-toolbar-label';
    label.textContent = wholeTable
      ? t('table.allSelected')
      : selection.kind === 'column'
        ? t('table.columnsSelected', { count })
        : t('table.rowsSelected', { count });
    toolbar.append(label);
    const sorted = [...selection.items].sort((a, b) => a - b);
    const first = sorted[0]!;
    const last = sorted.at(-1)!;
    if (this.editable && !wholeTable) {
      if (selection.kind === 'column') {
        toolbar.append(
          this.toolbarButton(t('table.insertLeft'), () => this.insert('column', first, count)),
          this.toolbarButton(t('table.insertRight'), () => this.insert('column', last + 1, count)),
        );
        for (const { align, label: text } of ALIGNMENTS) {
          const same = sorted.every((index) => this.model.align[index] === align);
          const button = this.toolbarButton(text, () => this.alignSelected(same ? null : align));
          button.setAttribute('aria-pressed', String(same));
          toolbar.append(button);
        }
      } else {
        toolbar.append(
          this.toolbarButton(t('table.insertAbove'), () => this.insert('row', first, count)),
          this.toolbarButton(t('table.insertBelow'), () => this.insert('row', last + 1, count)),
        );
      }
      if (count === 1) {
        const lastIndex =
          selection.kind === 'column' ? columnCount(this.model) - 1 : rowCount(this.model) - 1;
        const before = selection.kind === 'column' ? t('table.moveLeft') : t('panes.moveUp');
        const after = selection.kind === 'column' ? t('table.moveRight') : t('panes.moveDown');
        const min = selection.kind === 'column' ? 0 : 1;
        const up = this.toolbarButton(before, () => this.moveSelected(-1));
        const down = this.toolbarButton(after, () => this.moveSelected(1));
        up.disabled = first <= min;
        down.disabled = first >= lastIndex;
        toolbar.append(up, down);
      }
    }
    if (this.editable) {
      toolbar.append(
        this.toolbarButton(
          wholeTable ? t('table.deleteTable') : t('common.delete'),
          () => this.deleteSelected(),
          'mod-warning',
        ),
      );
    }
    toolbar.append(this.toolbarButton(t('table.done'), () => this.clearSelection()));
  }

  private clearSelection(): void {
    this.selection = null;
    this.afterSelectionChange();
  }

  // --- Tastatur ---

  private focusedCell(): { row: number; column: number } | null {
    const active = this.doc.activeElement;
    if (!(active instanceof HTMLTextAreaElement) || !this.dom.contains(active)) return null;
    return { row: Number(active.dataset['row']), column: Number(active.dataset['column']) };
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
    else if (target.closest('.table-toolbar')) {
      if (event.key === 'Escape') this.leaveToHandles();
    } else this.onHandleKey(event, target);
  }

  private onCellKey(event: KeyboardEvent, input: HTMLTextAreaElement): void {
    if (event.isComposing) return;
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

  private leaveToHandles(): void {
    const selection = this.selection;
    const index = selection ? [...selection.items][0]! : 0;
    (selection ? this.handleEl(selection.kind, index) : null)?.focus();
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
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.selection) {
      event.preventDefault();
      this.deleteSelected();
      return;
    }
    if (!kind) return;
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
