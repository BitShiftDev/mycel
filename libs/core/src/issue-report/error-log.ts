/** Ein Eintrag im {@link ErrorLog}. */
export interface ErrorLogEntry {
  /** Zeitpunkt des ersten Auftretens, Millisekunden seit 1970. */
  readonly time: number;
  readonly message: string;
  /** Wie oft dieselbe Meldung direkt hintereinander kam. */
  readonly count: number;
}

export interface ErrorLogOptions {
  /** Wie viele Einträge bleiben; ältere fallen heraus. Standard 20. */
  readonly limit?: number;
  /** Längere Meldungen werden gekürzt. Standard 2000 Zeichen. */
  readonly maxLength?: number;
}

/**
 * Die letzten Fehler der Sitzung, nur im Speicher (Bauplan 9.2, Zeile 5: „die letzten Fehler“ im
 * Fehlerbericht). Wiederholt sich eine Meldung direkt, zählt sie nur hoch: Ein Plugin, das in
 * jedem Bild scheitert, verdrängt sonst alles andere.
 */
export class ErrorLog {
  private readonly limit: number;
  private readonly maxLength: number;
  private readonly items: ErrorLogEntry[] = [];

  constructor(options: ErrorLogOptions = {}) {
    this.limit = Math.max(1, options.limit ?? 20);
    this.maxLength = Math.max(20, options.maxLength ?? 2000);
  }

  add(message: string, time = Date.now()): void {
    const text =
      message.length > this.maxLength ? `${message.slice(0, this.maxLength - 1)}…` : message;
    const last = this.items.at(-1);
    if (last?.message === text) {
      this.items[this.items.length - 1] = { ...last, count: last.count + 1 };
      return;
    }
    this.items.push({ time, message: text, count: 1 });
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit);
  }

  /** Älteste zuerst. */
  entries(): readonly ErrorLogEntry[] {
    return [...this.items];
  }

  clear(): void {
    this.items.length = 0;
  }
}

/** Zeilen eines Stacktrace, die im Bericht bleiben; der Rest ist selten nötig. */
const STACK_LINES = 6;

function describeValue(value: unknown): string {
  if (value instanceof Error) {
    const head = `${value.name}: ${value.message}`;
    const frames = (value.stack ?? '')
      .split('\n')
      .slice(1)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('at '))
      .slice(0, STACK_LINES);
    return [head, ...frames.map((line) => `    ${line}`)].join('\n');
  }
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Macht aus den Argumenten von `console.error` eine Zeile für das {@link ErrorLog}. */
export function formatLogArguments(args: readonly unknown[]): string {
  return args.map(describeValue).join(' ');
}
