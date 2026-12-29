const MINUTE_MS = 60_000;

/** So lange muss Ruhe sein, bevor eigene Änderungen hochgehen. */
export const WRITING_PAUSE_MS = 2 * MINUTE_MS;
/**
 * Mindestabstand zweier Abgleiche während der Arbeit, wenn der Nutzer nichts anderes wählt. Er bündelt die Uploads: Auf dem Server kann
 * an jedem ein Workflow hängen, etwa ein Wiki, das neu gebaut wird.
 */
export const MIN_GAP_MS = 10 * MINUTE_MS;
/** Wer ohne Pause schreibt, bekommt trotzdem spätestens dann einen Abgleich. */
export const MAX_WAIT_MS = 20 * MINUTE_MS;
/** Ohne eigene Änderungen: so oft nachsehen, ob andere Geräte etwas hochgeladen haben. */
export const IDLE_GAP_MS = 30 * MINUTE_MS;
/** Abstände, die der Nutzer wählen kann; `idle` ist `Infinity`, wenn keine Uhr nachsehen soll. */
export interface SyncGaps {
  readonly min: number;
  readonly idle: number;
}

/** Abstände nach Fehlern, etwa ohne Netz; der letzte gilt für alle weiteren. */
export const RETRY_MS = [1, 2, 5, 15, 30].map((minutes) => minutes * MINUTE_MS);

/**
 * Entscheidet, wann der nächste automatische Abgleich beginnt. Weiß nichts vom Sync selbst: Wer
 * abgleicht, meldet Beginn und Ausgang, der Zeitplan ruft `run` zur rechten Zeit.
 */
export class SyncSchedule {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private isActive = false;
  private isRunning = false;
  private firstChange: number | null = null;
  private lastChange = 0;
  private lastEnd = 0;
  private failures = 0;

  constructor(
    private readonly run: () => void,
    private readonly gaps: () => SyncGaps = () => ({ min: MIN_GAP_MS, idle: IDLE_GAP_MS }),
  ) {}

  /** Ob es Änderungen gibt, die noch kein Abgleich hochgeladen hat. */
  get hasChanges(): boolean {
    return this.firstChange !== null;
  }

  /** Beginnt zu planen; den ersten Abgleich stößt der Aufrufer selbst an. */
  start(): void {
    this.isActive = true;
    this.lastEnd = Date.now();
    this.plan();
  }

  stop(): void {
    this.isActive = false;
    this.plan();
  }

  /** Die gewählten Abstände haben sich geändert. */
  gapsChanged(): void {
    this.plan();
  }

  /** Im Vault hat sich etwas geändert. */
  changed(): void {
    this.lastChange = Date.now();
    this.firstChange ??= this.lastChange;
    this.plan();
  }

  /**
   * Ein Abgleich hat alles Bisherige erfasst. Was sich ab jetzt ändert, braucht den nächsten.
   * Der Rückgabewert meldet den Ausgang.
   */
  begin(): (succeeded: boolean) => void {
    const covered = this.firstChange;
    this.firstChange = null;
    this.isRunning = true;
    this.plan();
    return (succeeded) => {
      this.isRunning = false;
      this.lastEnd = Date.now();
      this.failures = succeeded ? 0 : this.failures + 1;
      if (!succeeded) this.firstChange = covered ?? this.firstChange;
      this.plan();
    };
  }

  /** Das Fenster ist wieder vorn: Vielleicht kommt der Nutzer gerade von einem anderen Gerät. */
  focused(): void {
    this.lookAfter(this.failures > 0 ? RETRY_MS[0]! : this.gaps().min);
  }

  /** Die App ist wieder vorn: Auf dem Handy schaut man oft nur kurz, was am Rechner entstanden ist. */
  resumed(): void {
    this.lookAfter(RETRY_MS[0]!);
  }

  private lookAfter(gap: number): void {
    if (Date.now() - this.lastEnd >= gap) this.runNow();
  }

  /** Das Netz ist wieder da. */
  online(): void {
    if (this.failures > 0) this.runNow();
  }

  private runNow(): void {
    if (this.isActive && !this.isRunning) this.run();
  }

  private plan(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.isActive || this.isRunning) return;
    const due = this.due();
    if (due === Infinity) return;
    this.timer = setTimeout(() => this.runNow(), Math.max(0, due - Date.now()));
  }

  private due(): number {
    if (this.failures > 0) {
      return this.lastEnd + RETRY_MS[Math.min(this.failures, RETRY_MS.length) - 1]!;
    }
    if (this.firstChange === null) return this.lastEnd + this.gaps().idle;
    const pause = Math.min(this.lastChange + WRITING_PAUSE_MS, this.firstChange + MAX_WAIT_MS);
    return Math.max(this.lastEnd + this.gaps().min, pause);
  }
}
