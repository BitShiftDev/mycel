import type { EditorView } from '@codemirror/view';

/**
 * Die Tabellenzelle, in der man gerade schreibt. Sie ist ein eigenes Eingabefeld im Editor; wer an
 * der Stelle des Cursors arbeitet, etwa eine Vorschlagsliste, fragt hier nach seiner im Dokument.
 */
export interface CellField {
  readonly input: HTMLTextAreaElement;
  /** Stelle des Cursors im Dokument; `null`, wenn in der Zelle Text markiert ist. */
  position(): number | null;
  /** Schreibt weiter, wo der Fokus die Zelle verlassen hat; `false`, wenn es sie nicht mehr gibt. */
  resume(): boolean;
}

const fields = new WeakMap<EditorView, CellField>();

/** Meldet die Zelle an, die den Fokus bekommt. */
export function setCellField(view: EditorView, field: CellField): void {
  fields.set(view, field);
}

/** Die Zelle mit dem Fokus; `null`, wenn man im Text oder woanders schreibt. */
export function cellFieldOf(view: EditorView): CellField | null {
  const field = fields.get(view);
  return field && field.input === view.dom.ownerDocument.activeElement ? field : null;
}
