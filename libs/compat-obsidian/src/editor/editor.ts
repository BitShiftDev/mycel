/** Position im Editor, Zeile und Zeichen ab 0 (`EditorPosition` in `obsidian.d.ts`). */
export interface EditorPosition {
  line: number;
  ch: number;
}

/** Bereich zwischen zwei Positionen (`EditorRange`). */
export interface EditorRange {
  from: EditorPosition;
  to: EditorPosition;
}

/** Bereich oder Cursor, wenn `to` fehlt (`EditorRangeOrCaret`). */
export interface EditorRangeOrCaret {
  from: EditorPosition;
  to?: EditorPosition;
}

/** Änderung: `text` ersetzt den Bereich oder wird bei `from` eingefügt (`EditorChange`). */
export interface EditorChange extends EditorRangeOrCaret {
  text: string;
}

/** Auswahl mit Anker und Cursor (`EditorSelection`). */
export interface EditorSelection {
  anchor: EditorPosition;
  head: EditorPosition;
}

/** Auswahl oder Cursor, wenn `head` fehlt (`EditorSelectionOrCaret`). */
export interface EditorSelectionOrCaret {
  anchor: EditorPosition;
  head?: EditorPosition;
}

/** Scrollposition und Größen (`EditorScrollInfo`). */
export interface EditorScrollInfo {
  left: number;
  top: number;
  width: number;
  height: number;
  clientWidth: number;
  clientHeight: number;
}

/** Mehrere Änderungen in einem Schritt (`EditorTransaction`). */
export interface EditorTransaction {
  replaceSelection?: string;
  changes?: EditorChange[];
  selections?: EditorRangeOrCaret[];
  selection?: EditorRangeOrCaret;
}

/** Befehle für {@link Editor.exec} (`EditorCommandName`). */
export type EditorCommandName =
  | 'goUp'
  | 'goDown'
  | 'goLeft'
  | 'goRight'
  | 'goStart'
  | 'goEnd'
  | 'goWordLeft'
  | 'goWordRight'
  | 'indentMore'
  | 'indentLess'
  | 'newlineAndIndent'
  | 'swapLineUp'
  | 'swapLineDown'
  | 'deleteLine'
  | 'toggleFold'
  | 'foldAll'
  | 'unfoldAll';

/**
 * Der Editor, wie Plugins ihn sehen (Bauplan 6.2, Stufe 1): Text, Auswahl und Scrollen über
 * Zeilen und Zeichen statt über Offsets. Mycel liefert {@link CodeMirrorEditor}; die Methoden
 * ohne `abstract` stützen sich nur auf die abstrakten, damit auch eigene Unterklassen von Plugins
 * sie erben.
 */
export abstract class Editor {
  /** Veraltet, aus der Zeit von CodeMirror 5: der Editor selbst. */
  getDoc(): this {
    return this;
  }

  abstract refresh(): void;
  abstract getValue(): string;
  abstract setValue(content: string): void;
  abstract getLine(line: number): string;

  /** Ersetzt den Text einer Zeile, ohne den Zeilenumbruch zu berühren. */
  setLine(n: number, text: string): void {
    this.replaceRange(text, { line: n, ch: 0 }, { line: n, ch: this.getLine(n).length });
  }

  abstract lineCount(): number;
  abstract lastLine(): number;
  abstract getSelection(): string;

  somethingSelected(): boolean {
    return this.listSelections().some(
      ({ anchor, head }) => anchor.line !== head.line || anchor.ch !== head.ch,
    );
  }

  abstract getRange(from: EditorPosition, to: EditorPosition): string;
  abstract replaceSelection(replacement: string, origin?: string): void;
  abstract replaceRange(
    replacement: string,
    from: EditorPosition,
    to?: EditorPosition,
    origin?: string,
  ): void;
  abstract getCursor(side?: 'from' | 'to' | 'head' | 'anchor'): EditorPosition;
  abstract listSelections(): EditorSelection[];

  /** Setzt den Cursor; `editor.setCursor(12, 3)` ist dasselbe wie `{ line: 12, ch: 3 }`. */
  setCursor(pos: EditorPosition | number, ch?: number): void {
    const position = typeof pos === 'number' ? { line: pos, ch: ch ?? 0 } : pos;
    this.setSelection(position, position);
  }

  abstract setSelection(anchor: EditorPosition, head?: EditorPosition): void;
  abstract setSelections(ranges: EditorSelectionOrCaret[], main?: number): void;
  abstract focus(): void;
  abstract blur(): void;
  abstract hasFocus(): boolean;
  abstract getScrollInfo(): { top: number; left: number };
  abstract scrollTo(x?: number | null, y?: number | null): void;
  abstract scrollIntoView(range: EditorRange, center?: boolean): void;
  abstract undo(): void;
  abstract redo(): void;
  abstract exec(command: EditorCommandName): void;
  abstract transaction(tx: EditorTransaction, origin?: string): void;
  abstract wordAt(pos: EditorPosition): EditorRange | null;
  abstract posToOffset(pos: EditorPosition): number;
  abstract offsetToPos(offset: number): EditorPosition;

  /**
   * Geht alle Zeilen durch, die eine Auswahl berührt: erst `read` für jede Zeile, dann `write`,
   * dessen Änderungen gemeinsam in einem Schritt landen. Eine Auswahl, die am Anfang einer Zeile
   * endet, zählt diese Zeile nicht mit. Mit `ignoreEmpty` fallen leere Zeilen weg, sofern die
   * Auswahl mehrere Zeilen umfasst.
   */
  processLines<T>(
    read: (line: number, lineText: string) => T | null,
    write: (line: number, lineText: string, value: T | null) => EditorChange | void,
    ignoreEmpty = false,
  ): void {
    const lines = new Set<number>();
    for (const { anchor, head } of this.listSelections()) {
      const [from, to] = ordered(anchor, head);
      const last = to.line > from.line && to.ch === 0 ? to.line - 1 : to.line;
      for (let line = from.line; line <= last; line++) {
        if (ignoreEmpty && last > from.line && this.getLine(line).length === 0) continue;
        lines.add(line);
      }
    }
    const sorted = [...lines].sort((a, b) => a - b);
    const values = sorted.map((line) => read(line, this.getLine(line)));
    const changes: EditorChange[] = [];
    sorted.forEach((line, index) => {
      const change = write(line, this.getLine(line), values[index] ?? null);
      if (change) changes.push(change);
    });
    if (changes.length > 0) this.transaction({ changes });
  }
}

/** Die beiden Positionen in Dokumentreihenfolge. */
export function ordered(a: EditorPosition, b: EditorPosition): [EditorPosition, EditorPosition] {
  return a.line < b.line || (a.line === b.line && a.ch <= b.ch) ? [a, b] : [b, a];
}
