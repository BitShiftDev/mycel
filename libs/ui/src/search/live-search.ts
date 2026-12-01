import { signal } from '@angular/core';
import type { SearchHit } from '@mycel/core';

export interface LiveSearchOptions {
  /** Ruhezeit nach der letzten Anfrage, bevor gesucht wird. */
  readonly delayMs?: number;
  /** Spätestens nach dieser Zeit wird gesucht, auch wenn ständig Neues kommt (Index läuft). */
  readonly maxWaitMs?: number;
}

/**
 * Sucht beim Tippen und bei Änderungen im Vault, ohne den Worker zu überfluten: Anfragen werden
 * zusammengefasst (Ruhezeit, aber höchstens `maxWaitMs` Verzug, damit Treffer auch während des
 * ersten Index-Durchlaufs erscheinen), und nur die Antwort der jüngsten Suche zählt.
 */
export class LiveSearch {
  readonly hits = signal<readonly SearchHit[]>([]);
  readonly error = signal<string | null>(null);
  /** Ob eine Suche aussteht oder läuft. */
  readonly searching = signal(false);

  private readonly delayMs: number;
  private readonly maxWaitMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private waitingSince = 0;
  private pending: (() => Promise<readonly SearchHit[]>) | null = null;
  private generation = 0;

  constructor(options: LiveSearchOptions = {}) {
    this.delayMs = options.delayMs ?? 200;
    this.maxWaitMs = options.maxWaitMs ?? 1000;
  }

  /**
   * Plant eine Suche. `run` ohne Wert leert die Treffer sofort, etwa bei leerer Abfrage.
   * `immediate` sucht ohne Ruhezeit, etwa nach Eingabe.
   */
  schedule(run: (() => Promise<readonly SearchHit[]>) | null, immediate = false): void {
    this.generation++;
    if (!run) {
      this.cancelTimer();
      this.pending = null;
      this.hits.set([]);
      this.error.set(null);
      this.searching.set(false);
      return;
    }
    this.pending = run;
    this.searching.set(true);
    const now = Date.now();
    if (immediate) {
      this.cancelTimer();
      this.flush();
      return;
    }
    if (this.timer === null) this.waitingSince = now;
    else if (now - this.waitingSince >= this.maxWaitMs) return;
    else clearTimeout(this.timer);
    const remaining = this.maxWaitMs - (now - this.waitingSince);
    this.timer = setTimeout(() => this.flush(), Math.min(this.delayMs, remaining));
  }

  dispose(): void {
    this.generation++;
    this.cancelTimer();
    this.pending = null;
  }

  private flush(): void {
    this.timer = null;
    const run = this.pending;
    this.pending = null;
    if (!run) return;
    const generation = this.generation;
    run().then(
      (hits) => {
        if (generation !== this.generation) return;
        this.hits.set(hits);
        this.error.set(null);
        this.searching.set(false);
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        this.hits.set([]);
        this.error.set(error instanceof Error ? error.message : String(error));
        this.searching.set(false);
      },
    );
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
