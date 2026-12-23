/** Nach einem Durchlauf ruht die Anzeige so viel Mal länger, wie er gedauert hat. */
const REST_FACTOR = 4;
/** Länger bleibt die Anzeige nie zurück. */
const MAX_REST_MS = 2000;
/** Was so schnell fertig ist, braucht keine Pause; ein kleiner Vault merkt von allem hier nichts. */
const CHEAP_MS = 8;

/**
 * Meldet Änderungen weiter, ohne dass die Anzeige den Rest blockiert. Übersichten wie „Tags“ gehen
 * bei jeder Meldung über alle Notizen. Liest der Index viele Notizen, beim Öffnen oder nach einem
 * Sync, und jede meldet sich einzeln, wächst der Aufwand quadratisch mit dem Vault.
 *
 * Die erste Änderung geht sofort durch. Dauert es, bis die Anzeige damit fertig ist, folgt eine
 * Pause im Verhältnis dazu; was währenddessen kommt, wird danach zu einer Meldung.
 */
export class PacedUpdates {
  private state: 'idle' | 'drawing' | 'resting' = 'idle';
  private missed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly update: () => void) {}

  request(): void {
    if (this.state === 'resting') {
      this.missed = true;
      return;
    }
    // Solange die Anzeige noch nicht dran war, kostet eine weitere Meldung nichts.
    this.update();
    if (this.state === 'drawing') return;
    this.state = 'drawing';
    const start = performance.now();
    // Angular plant das Zeichnen beim Ändern des Signals ein, also vor diesem Timer.
    this.timer = setTimeout(() => this.rest(performance.now() - start), 0);
  }

  /** Verwirft, was noch aussteht. */
  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.state = 'idle';
    this.missed = false;
  }

  private rest(cost: number): void {
    if (cost < CHEAP_MS) {
      this.timer = null;
      this.state = 'idle';
      return;
    }
    this.state = 'resting';
    this.timer = setTimeout(
      () => {
        const missed = this.missed;
        this.dispose();
        if (missed) this.request();
      },
      Math.min(cost * REST_FACTOR, MAX_REST_MS),
    );
  }
}
