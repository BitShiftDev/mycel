import { t } from '@mycel/i18n';
import {
  cursorCharLeft,
  cursorCharRight,
  cursorDocEnd,
  cursorDocStart,
  cursorGroupLeft,
  cursorGroupRight,
  cursorLineDown,
  cursorLineUp,
  deleteLine,
  indentLess,
  indentMore,
  insertNewlineAndIndent,
  moveLineDown,
  moveLineUp,
  redo,
  undo,
} from '@codemirror/commands';
import { foldAll, toggleFold, unfoldAll } from '@codemirror/language';
import {
  EditorSelection as Selection,
  type ChangeSpec,
  type EditorState,
  type Text,
} from '@codemirror/state';
import { EditorView, type Command } from '@codemirror/view';
import {
  cellFieldOf,
  clickableTokenAt,
  insertInCell,
  lastCellFieldOf,
  placeInCell,
} from '@mycel/api-v2';
import {
  Editor,
  ordered,
  type EditorChange,
  type EditorCommandName,
  type EditorPosition,
  type EditorRange,
  type EditorScrollInfo,
  type EditorSelection,
  type EditorSelectionOrCaret,
  type EditorTransaction,
} from './editor';
import {
  indentLines,
  toggleBlockquote,
  toggleBulletList,
  toggleCheckList,
  toggleFormatting,
  toggleNumberedList,
  type MarkdownFormatting,
} from './editor-formatting';

/** CodeMirror-Befehle hinter {@link Editor.exec}; Zustandsbefehle nehmen die View ebenso. */
const COMMANDS: Readonly<Record<EditorCommandName, Command>> = {
  goUp: cursorLineUp,
  goDown: cursorLineDown,
  goLeft: cursorCharLeft,
  goRight: cursorCharRight,
  goStart: cursorDocStart,
  goEnd: cursorDocEnd,
  goWordLeft: cursorGroupLeft,
  goWordRight: cursorGroupRight,
  indentMore,
  indentLess,
  newlineAndIndent: insertNewlineAndIndent,
  swapLineUp: moveLineUp,
  swapLineDown: moveLineDown,
  deleteLine,
  toggleFold,
  foldAll,
  unfoldAll,
};

/** Link oder Tag an einer Stelle, wie {@link CodeMirrorEditor.getClickableTokenAt} ihn liefert. */
export interface EditorClickableToken {
  type: 'internal-link' | 'external-link' | 'tag';
  text: string;
  displayText?: string;
  start: EditorPosition;
  end: EditorPosition;
}

/** Rechteck einer Stelle in Fensterkoordinaten. */
export interface EditorCoords {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Zu jedem Editor, woraus er entstanden ist; für `EditorSuggest.trigger`. */
const sources = new WeakMap<Editor, EditorViewSource>();

/** Die Quelle eines Editors, in Notizen die `MarkdownView` aus API v2; nicht Teil der Plugin-API. */
export function sourceOfEditor(editor: Editor): EditorViewSource | null {
  return sources.get(editor) ?? null;
}

/** Woher der Editor seine CodeMirror-View bekommt; beim Wechsel ins Popout bleibt sie dieselbe. */
export interface EditorViewSource {
  readonly editorView: EditorView;
}

/**
 * {@link Editor} auf CodeMirror 6. Zeilen und Zeichen werden auf Offsets umgerechnet und dabei
 * auf das Dokument begrenzt, damit Positionen hinter dem Ende nicht werfen.
 *
 * Steht der Cursor in einer Tabellenzelle, die in Mycel ein eigenes Eingabefeld ist, gilt seine
 * Stelle im Quelltext der Tabelle. So sortiert Advanced Tables die Tabelle, in der man schreibt.
 *
 * `cm` ist inoffiziell, aber von 15 der Top-100-Plugins genutzt (Bauplan 6.2, Stufe 3); es ist
 * die eine `EditorView` des Editors aus den geteilten CodeMirror-Modulen.
 */
export class CodeMirrorEditor extends Editor {
  readonly #source: EditorViewSource;
  /**
   * Inoffiziell (Stufe 3): die Teilansicht, der der Editor gehört; Icon Folder liest daran `file`,
   * Metadata Menu, ob gerade eine Tabelle bearbeitet wird.
   */
  declare editorComponent?: unknown;

  constructor(source: EditorViewSource, component?: unknown) {
    super();
    this.#source = source;
    sources.set(this, source);
    // Nicht aufzählbar: Der Verweis ist zyklisch, und Plugins kopieren Editoren.
    Object.defineProperty(this, 'editorComponent', {
      value: component,
      writable: true,
      configurable: true,
    });
  }

  /** Inoffiziell (Stufe 3): die CodeMirror-View. */
  get cm(): EditorView {
    return this.#source.editorView;
  }

  /** Inoffiziell (Stufe 3): die CodeMirror-View, in die gerade getippt wird; hier immer `cm`. */
  get activeCM(): EditorView {
    return this.cm;
  }

  /**
   * Inoffiziell (Stufe 3): `.markdown-source-view` um den Editor herum. Excalidraw setzt am
   * Rahmen darüber das Thema seiner Zeichnung.
   */
  get containerEl(): HTMLElement {
    return this.cm.dom.parentElement ?? this.cm.dom;
  }

  refresh(): void {
    this.cm.requestMeasure();
  }

  getValue(): string {
    return this.#doc.toString();
  }

  setValue(content: string): void {
    this.cm.dispatch({
      changes: { from: 0, to: this.#doc.length, insert: content },
      userEvent: 'set',
    });
  }

  getLine(line: number): string {
    const doc = this.#doc;
    return line >= 0 && line < doc.lines ? doc.line(line + 1).text : '';
  }

  lineCount(): number {
    return this.#doc.lines;
  }

  lastLine(): number {
    return this.#doc.lines - 1;
  }

  /** Text aller Auswahlbereiche, durch Zeilenumbrüche getrennt. */
  getSelection(): string {
    const { state } = this.cm;
    return this.#selection.ranges
      .filter((range) => !range.empty)
      .map((range) => state.sliceDoc(range.from, range.to))
      .join('\n');
  }

  getRange(from: EditorPosition, to: EditorPosition): string {
    const [start, end] = ordered(from, to);
    return this.cm.state.sliceDoc(this.posToOffset(start), this.posToOffset(end));
  }

  /** Ersetzt jede Auswahl; der Cursor steht danach hinter dem eingefügten Text. */
  replaceSelection(replacement: string, origin?: string): void {
    const cell = lastCellFieldOf(this.cm)?.input;
    if (cell && !cell.readOnly) {
      insertInCell(cell, replacement);
      return;
    }
    this.cm.dispatch(this.cm.state.replaceSelection(replacement), {
      userEvent: origin ?? 'input',
      scrollIntoView: true,
    });
  }

  replaceRange(
    replacement: string,
    from: EditorPosition,
    to?: EditorPosition,
    origin?: string,
  ): void {
    const [start, end] = ordered(from, to ?? from);
    this.cm.dispatch({
      changes: { from: this.posToOffset(start), to: this.posToOffset(end), insert: replacement },
      userEvent: origin ?? 'input',
    });
  }

  getCursor(side: 'from' | 'to' | 'head' | 'anchor' = 'head'): EditorPosition {
    const range = this.#selection.main;
    const offset =
      side === 'from'
        ? range.from
        : side === 'to'
          ? range.to
          : side === 'anchor'
            ? range.anchor
            : range.head;
    return this.offsetToPos(offset);
  }

  listSelections(): EditorSelection[] {
    return this.#selection.ranges.map((range) => ({
      anchor: this.offsetToPos(range.anchor),
      head: this.offsetToPos(range.head),
    }));
  }

  setSelection(anchor: EditorPosition, head?: EditorPosition): void {
    const selection = {
      anchor: this.posToOffset(anchor),
      head: this.posToOffset(head ?? anchor),
    };
    if (placeInCell(this.cm, selection.anchor, selection.head)) return;
    this.cm.dispatch({ selection, userEvent: 'select' });
  }

  setSelections(ranges: EditorSelectionOrCaret[], main?: number): void {
    if (ranges.length === 0) return;
    const selection = Selection.create(
      ranges.map((range) =>
        Selection.range(
          this.posToOffset(range.anchor),
          this.posToOffset(range.head ?? range.anchor),
        ),
      ),
      Math.min(Math.max(main ?? ranges.length - 1, 0), ranges.length - 1),
    );
    this.cm.dispatch({ selection, userEvent: 'select' });
  }

  focus(): void {
    if (!lastCellFieldOf(this.cm)?.resume()) this.cm.focus();
  }

  blur(): void {
    this.cm.contentDOM.blur();
  }

  hasFocus(): boolean {
    return this.cm.hasFocus || cellFieldOf(this.cm) !== null;
  }

  getScrollInfo(): EditorScrollInfo {
    const { scrollDOM } = this.cm;
    return {
      left: scrollDOM.scrollLeft,
      top: scrollDOM.scrollTop,
      width: scrollDOM.scrollWidth,
      height: scrollDOM.scrollHeight,
      clientWidth: scrollDOM.clientWidth,
      clientHeight: scrollDOM.clientHeight,
    };
  }

  /** `null` oder ausgelassen lässt die jeweilige Richtung, wie sie ist. */
  scrollTo(x?: number | null, y?: number | null): void {
    const { scrollDOM } = this.cm;
    if (typeof x === 'number') scrollDOM.scrollLeft = x;
    if (typeof y === 'number') scrollDOM.scrollTop = y;
  }

  scrollIntoView(range: EditorRange, center = false): void {
    const target = Selection.range(this.posToOffset(range.from), this.posToOffset(range.to));
    this.cm.dispatch({
      effects: EditorView.scrollIntoView(target, { y: center ? 'center' : 'nearest' }),
    });
  }

  undo(): void {
    undo(this.cm);
  }

  redo(): void {
    redo(this.cm);
  }

  exec(command: EditorCommandName): void {
    const run = COMMANDS[command] as Command | undefined;
    if (!run) throw new Error(t('pluginErrors.unknownEditorCommand', { command: String(command) }));
    run(this.cm);
  }

  /**
   * Alle Änderungen beziehen sich auf den Text vor der Transaktion; eine neue Auswahl auf den
   * Text danach. Ohne Auswahl wandert sie mit den Änderungen, nach `replaceSelection` steht der
   * Cursor hinter dem eingefügten Text.
   */
  transaction(tx: EditorTransaction, origin?: string): void {
    const { state } = this.cm;
    const specs: ChangeSpec[] = (tx.changes ?? []).map((change) => this.#changeSpec(change));
    if (tx.replaceSelection !== undefined) {
      const insert = tx.replaceSelection;
      for (const range of state.selection.ranges)
        specs.push({ from: range.from, to: range.to, insert });
    }
    const changes = state.changes(specs);
    const newDoc = changes.apply(state.doc);

    let selection: Selection | undefined;
    const ranges = tx.selections ?? (tx.selection ? [tx.selection] : null);
    if (ranges && ranges.length > 0) {
      selection = Selection.create(
        ranges.map((range) =>
          Selection.range(offsetIn(newDoc, range.from), offsetIn(newDoc, range.to ?? range.from)),
        ),
      );
    } else if (tx.replaceSelection !== undefined) {
      selection = Selection.create(
        state.selection.ranges.map((range) => Selection.cursor(changes.mapPos(range.to, 1))),
        state.selection.mainIndex,
      );
    }
    this.cm.dispatch({
      changes,
      ...(selection ? { selection } : {}),
      userEvent: origin ?? 'input',
    });
  }

  wordAt(pos: EditorPosition): EditorRange | null {
    const range = this.cm.state.wordAt(this.posToOffset(pos));
    return range ? { from: this.offsetToPos(range.from), to: this.offsetToPos(range.to) } : null;
  }

  /**
   * Inoffiziell (Stufe 3): Rechteck einer Stelle in Fensterkoordinaten, `null` außerhalb des
   * gezeichneten Bereichs. Editing Toolbar übergibt Zeile und Zeichen, Highlightr einen Offset.
   */
  coordsAtPos(pos: EditorPosition | number): EditorCoords | null {
    const offset = typeof pos === 'number' ? pos : this.posToOffset(pos);
    const coords = this.cm.coordsAtPos(Math.min(Math.max(offset, 0), this.#doc.length));
    return coords && toCoords(coords);
  }

  /** Inoffiziell (Stufe 3): Link oder Tag an einer Stelle (Hover Editor, Tag Wrangler). */
  getClickableTokenAt(pos: EditorPosition): EditorClickableToken | null {
    const token = clickableTokenAt(this.cm.state, this.posToOffset(pos));
    if (!token) return null;
    const { from, to, ...rest } = token;
    return { ...rest, start: this.offsetToPos(from), end: this.offsetToPos(to) };
  }

  /** Inoffiziell (Stufe 3): Auszeichnung an- oder ausschalten, etwa `bold` (Editing Toolbar). */
  toggleMarkdownFormatting(type: MarkdownFormatting): void {
    toggleFormatting(this.cm, type);
  }

  toggleBulletList(): void {
    toggleBulletList(this.cm);
  }

  toggleNumberList(): void {
    toggleNumberedList(this.cm);
  }

  /** Mit `cycle` hakt ein weiterer Aufruf die Aufgaben ab, statt sie zurückzunehmen. */
  toggleCheckList(cycle?: boolean): void {
    toggleCheckList(this.cm, cycle);
  }

  toggleBlockquote(): void {
    toggleBlockquote(this.cm);
  }

  indentList(): void {
    indentLines(this.cm, true);
  }

  unindentList(): void {
    indentLines(this.cm, false);
  }

  posToOffset(pos: EditorPosition): number {
    return offsetIn(this.#doc, pos);
  }

  offsetToPos(offset: number): EditorPosition {
    const doc = this.#doc;
    const clamped = Math.min(Math.max(Math.trunc(offset) || 0, 0), doc.length);
    const line = doc.lineAt(clamped);
    return { line: line.number - 1, ch: clamped - line.from };
  }

  /** Die Auswahl im Editor oder in der Tabellenzelle, in der man zuletzt schrieb. */
  get #selection(): Selection {
    const cell = lastCellFieldOf(this.cm)?.selection();
    return cell ? Selection.single(cell.anchor, cell.head) : this.cm.state.selection;
  }

  get #doc(): Text {
    return (this.cm.state as EditorState).doc;
  }

  #changeSpec(change: EditorChange): ChangeSpec {
    const [from, to] = ordered(change.from, change.to ?? change.from);
    return { from: this.posToOffset(from), to: this.posToOffset(to), insert: change.text };
  }
}

function toCoords({ left, right, top, bottom }: EditorCoords): EditorCoords {
  return { left, right, top, bottom };
}

/** Offset einer Position in `doc`, begrenzt auf vorhandene Zeilen und Zeichen. */
function offsetIn(doc: Text, pos: EditorPosition): number {
  const lineNumber = Math.min(Math.max(Math.trunc(pos.line) || 0, 0), doc.lines - 1) + 1;
  const line = doc.line(lineNumber);
  const ch = Math.min(Math.max(Math.trunc(pos.ch) || 0, 0), line.length);
  return line.from + ch;
}
