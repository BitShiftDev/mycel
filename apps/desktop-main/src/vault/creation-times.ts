import type { Stats } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

type FileIdentity = Pick<Stats, 'ino' | 'birthtimeMs'>;

/** Wartezeit, bis Änderungen in die Datei kommen; Notizen speichern oft kurz hintereinander. */
const PERSIST_DELAY_MS = 1000;

/**
 * Nummer im Dateisystem samt Entstehungszeit: Nummern werden wiederverwendet, das Paar nicht. Die
 * Kennung des Geräts fehlt, weil manche Dateisysteme sie bei jedem Einhängen neu vergeben.
 */
function keyOf(file: FileIdentity): string {
  return `${file.ino}:${file.birthtimeMs}`;
}

/**
 * Merkt sich, wann eine Notiz wirklich entstanden ist. Beim Speichern tauscht Mycel die Datei aus
 * (`writeAtomic`), und für das Dateisystem ist sie danach neu; „Erstellt“ in Suche, Bases und
 * Plugins spränge sonst mit jedem Speichern auf jetzt.
 *
 * Der Schlüssel hängt an der Datei selbst, nicht am Pfad, und übersteht so auch Umbenennungen durch
 * andere Programme. Die Liste liegt im Profil: Sie gilt nur für die Dateien dieses Rechners.
 */
export class CreationTimes {
  private loading: Promise<Map<string, number>> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  /** Die gemerkte Zeit; `undefined`, wenn die des Dateisystems stimmt. */
  async originalOf(file: FileIdentity): Promise<number | undefined> {
    return (await this.load()).get(keyOf(file));
  }

  /** Überträgt die Entstehungszeit auf die Datei, die eine andere ersetzt hat. */
  async carryOver(before: FileIdentity, after: FileIdentity): Promise<void> {
    const times = await this.load();
    const original = times.get(keyOf(before)) ?? before.birthtimeMs;
    times.delete(keyOf(before));
    // Manche Dateisysteme kennen keine Entstehungszeit, andere behalten sie beim Austausch.
    if (original > 0 && original !== after.birthtimeMs) times.set(keyOf(after), original);
    this.timer ??= setTimeout(() => void this.flush(), PERSIST_DELAY_MS);
  }

  /** Was vor dem Beenden noch zu schreiben ist; `null`, wenn alles gesichert ist. */
  beforeExit(): Promise<void> | null {
    return this.timer === null ? null : this.flush();
  }

  /** Schreibt sofort, was noch aussteht. */
  flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const next = this.queue.then(() => this.persist());
    this.queue = next;
    return next;
  }

  private load(): Promise<Map<string, number>> {
    this.loading ??= (async () => {
      try {
        const parsed: unknown = JSON.parse(await readFile(this.filePath, 'utf8'));
        const times = (parsed as { times?: unknown } | null)?.times;
        return new Map(
          Object.entries((times ?? {}) as Record<string, unknown>).filter(
            (entry): entry is [string, number] => typeof entry[1] === 'number',
          ),
        );
      } catch {
        return new Map<string, number>();
      }
    })();
    return this.loading;
  }

  private async persist(): Promise<void> {
    try {
      const times = Object.fromEntries(await this.load());
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.tmp`;
      await writeFile(temporary, JSON.stringify({ version: 1, times }), 'utf8');
      await rename(temporary, this.filePath);
    } catch (error) {
      console.error('Entstehungszeiten der Notizen ließen sich nicht merken:', error);
    }
  }
}
