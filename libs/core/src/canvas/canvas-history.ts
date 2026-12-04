import type { CanvasDocument } from './canvas-data';

/** So viele Schritte lassen sich zurücknehmen. */
const LIMIT = 200;

/**
 * Verlauf eines Canvas für Rückgängig und Wiederholen (Leitlinie „Rückgängig statt Rückfrage“).
 * Die Dokumente sind unveränderlich, ein Schritt kostet also nur die geänderten Teile.
 */
export class CanvasHistory {
  private past: CanvasDocument[] = [];
  private future: CanvasDocument[] = [];
  private mergeKey: string | null = null;

  constructor(private current: CanvasDocument) {}

  get document(): CanvasDocument {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Übernimmt einen neuen Stand. Folgen Änderungen mit demselben `mergeKey` aufeinander, etwa
   * Schritte mit den Pfeiltasten, nimmt Rückgängig sie zusammen zurück.
   * @returns ob sich etwas geändert hat.
   */
  apply(next: CanvasDocument, mergeKey: string | null = null): boolean {
    if (next === this.current) return false;
    if (mergeKey === null || mergeKey !== this.mergeKey) {
      this.past.push(this.current);
      if (this.past.length > LIMIT) this.past.shift();
    }
    this.mergeKey = mergeKey;
    this.future = [];
    this.current = next;
    return true;
  }

  /** Beendet das Zusammenfassen; die nächste Änderung ist ein eigener Schritt. */
  seal(): void {
    this.mergeKey = null;
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.current);
    this.current = previous;
    this.mergeKey = null;
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.current);
    this.current = next;
    this.mergeKey = null;
    return true;
  }

  /** Beginnt von vorn, etwa wenn die Datei von außen geändert wurde. */
  reset(document: CanvasDocument): void {
    this.current = document;
    this.past = [];
    this.future = [];
    this.mergeKey = null;
  }

  /**
   * Ändert alle Stände gleich, ohne einen Schritt anzulegen: Nach dem Umbenennen einer Datei darf
   * Rückgängig nicht den alten Pfad zurückholen.
   */
  rewrite(change: (document: CanvasDocument) => CanvasDocument): void {
    this.past = this.past.map(change);
    this.future = this.future.map(change);
    this.current = change(this.current);
  }
}
