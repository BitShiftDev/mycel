import type { EditorView } from '@codemirror/view';

/**
 * Die Tabellenzelle, in der man gerade schreibt. Sie ist ein eigenes Eingabefeld im Editor; wer an
 * der Stelle des Cursors arbeitet, etwa eine Vorschlagsliste, fragt hier nach seiner im Dokument.
 */
export interface CellField {
  readonly input: HTMLTextAreaElement;
  /** Stelle des Cursors im Dokument; `null`, wenn in der Zelle Text markiert ist. */
  position(): number | null;
  /** Cursor oder markierter Text als Stellen im Dokument; `null`, wenn es die Zelle nicht gibt. */
  selection(): { readonly anchor: number; readonly head: number } | null;
  /** Schreibt weiter, wo der Fokus die Zelle verlassen hat; `false`, wenn es sie nicht mehr gibt. */
  resume(): boolean;
}

const fields = new WeakMap<EditorView, CellField>();

/** Meldet die Zelle an, die den Fokus bekommt. */
export function setCellField(view: EditorView, field: CellField): void {
  fields.set(view, field);
}

/** Die Zelle gilt nicht mehr, weil der Cursor des Editors dran ist. */
export function forgetCellField(view: EditorView): void {
  fields.delete(view);
}

/**
 * Die Zelle, in der man zuletzt schrieb, auch wenn der Fokus gerade woanders liegt, etwa auf einem
 * Knopf in der Seitenleiste; `null`, sobald der Cursor des Editors wieder gilt.
 */
export function lastCellFieldOf(view: EditorView): CellField | null {
  const field = fields.get(view);
  return field?.input.isConnected ? field : null;
}

/** Bringt den Cursor an eine Stelle im Dokument, die in einer Tabelle liegt. */
type CellPlacer = (anchor: number, head: number) => boolean;

const placers = new WeakMap<EditorView, CellPlacer>();

/** Der Tabellen-Editor meldet an, wie er den Cursor in eine Zelle setzt. */
export function setCellPlacer(view: EditorView, placer: CellPlacer | null): void {
  if (placer) placers.set(view, placer);
  else placers.delete(view);
}

/**
 * Setzt den Cursor in eine Zelle, wenn man zuletzt in einer schrieb und die Stelle in einer liegt.
 * Käme er stattdessen in den Editor, stünde statt der Tabelle ihr Quelltext da.
 */
export function placeInCell(view: EditorView, anchor: number, head: number): boolean {
  return fields.has(view) && (placers.get(view)?.(anchor, head) ?? false);
}

/** Die Zelle mit dem Fokus; `null`, wenn man im Text oder woanders schreibt. */
export function cellFieldOf(view: EditorView): CellField | null {
  const field = fields.get(view);
  return field && field.input === view.dom.ownerDocument.activeElement ? field : null;
}
