import { Emitter, type Unsubscribe } from '../events/emitter';
import type { Vault, VaultEvent } from '../vault/vault';
import type { VaultFile } from '../vault/vault-entry';
import type { Snapshot, SnapshotStorage } from './snapshot-storage';

/** Einstellungen der Dateiwiederherstellung, Format von `file-recovery.json`. */
export interface FileRecoverySettings {
  /** Mindestabstand zwischen zwei automatischen Snapshots einer Datei, in Minuten. */
  readonly intervalMinutes: number;
  /** Wie lange Snapshots aufbewahrt werden, in Tagen. */
  readonly keepDays: number;
}

export const DEFAULT_FILE_RECOVERY_SETTINGS: FileRecoverySettings = {
  intervalMinutes: 5,
  keepDays: 7,
};

/** Nur Textformate, die Mycel selbst bearbeitet. */
export const RECOVERABLE_EXTENSIONS: readonly string[] = ['md', 'canvas'];
/** Größere Texte werden nicht gesichert, damit die Ablage nicht überläuft (Zeichen). */
export const MAX_SNAPSHOT_LENGTH = 5 * 1024 * 1024;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function bounded(value: unknown, fallback: number, max: number): number {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(1, Math.round(number)));
}

/** Liest `file-recovery.json`; kaputte oder fehlende Werte bekommen die Voreinstellung. */
export function fileRecoverySettingsFromJson(json: Record<string, unknown>): FileRecoverySettings {
  const fallback = DEFAULT_FILE_RECOVERY_SETTINGS;
  return {
    intervalMinutes: bounded(json['intervalMinutes'], fallback.intervalMinutes, 24 * 60),
    keepDays: bounded(json['keepDays'], fallback.keepDays, 3650),
  };
}

/** Eine Datei, zu der es Snapshots gibt. */
export interface RecoverableFile {
  readonly path: string;
  readonly count: number;
  /** Zeitpunkt des neuesten Snapshots. */
  readonly latest: number;
  /** Ob es die Datei im Vault noch gibt; sonst lässt sie sich nur wiederherstellen. */
  readonly exists: boolean;
}

export interface FileRecoveryOptions {
  /** Wird bei jeder Verwendung gelesen, damit Änderungen sofort gelten. */
  readonly settings?: () => FileRecoverySettings;
  readonly now?: () => number;
  /** Fehler beim Lesen oder Speichern; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
}

interface Pending {
  data: string;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * Dateiwiederherstellung (Bauplan 5, P4: file-recovery): sichert Stände von Notizen und Canvas,
 * damit versehentliches Löschen von Text, ein Fehler eines Plugins oder ein Sync-Konflikt sich
 * zurücknehmen lassen.
 *
 * Nach einer Änderung entsteht höchstens alle {@link FileRecoverySettings.intervalMinutes} Minuten
 * ein Snapshot; Änderungen dazwischen werden gemerkt und nachgeholt, auch wenn die Datei
 * inzwischen gelöscht oder der Vault geschlossen wird. {@link capture} sichert sofort: etwa beim
 * Öffnen einer Notiz, damit der Stand vor der ersten Änderung erhalten bleibt. Gleiche Stände
 * werden nicht doppelt gespeichert. Snapshots folgen Umbenennungen und überleben das Löschen.
 */
export class FileRecovery {
  private readonly pending = new Map<string, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  private readonly events = new Emitter<void>();
  private readonly settings: () => FileRecoverySettings;
  private readonly now: () => number;
  private readonly onError: (error: unknown) => void;
  private readonly unsubscribe: Unsubscribe;
  private disposed = false;

  constructor(
    private readonly vault: Vault,
    private readonly storage: SnapshotStorage,
    options: FileRecoveryOptions = {},
  ) {
    this.settings = options.settings ?? (() => DEFAULT_FILE_RECOVERY_SETTINGS);
    this.now = options.now ?? Date.now;
    this.onError = options.onError ?? ((error) => console.error('Dateiwiederherstellung:', error));
    this.unsubscribe = vault.on((event) => this.follow(event));
  }

  /** Meldet neue, verschobene und entfernte Snapshots. */
  on(listener: () => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Ob Dateien mit diesem Pfad gesichert werden. */
  covers(path: string): boolean {
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    return RECOVERABLE_EXTENSIONS.includes(extension);
  }

  /** Sichert den Stand auf der Festplatte sofort; liefert, ob ein neuer Snapshot entstand. */
  capture(path: string): Promise<boolean> {
    const file = this.vault.getFile(path);
    if (this.disposed || !file || !this.covers(file.path)) return Promise.resolve(false);
    const target = file.path;
    const read = this.vault.read(file);
    // Behandelt, bevor die Warteschlange drankommt; sonst gilt ein Lesefehler als unbehandelt.
    read.catch(() => undefined);
    return this.enqueue(async () => {
      const data = await read;
      // Der gelesene Stand ist mindestens so neu wie alles Gemerkte.
      this.drop(target);
      return this.store(target, data);
    }, false);
  }

  /** Dateien mit Snapshots, die zuletzt gesicherte zuerst. */
  files(): Promise<RecoverableFile[]> {
    return this.enqueue(async () => {
      const byPath = new Map<string, { count: number; latest: number }>();
      for (const { path, time } of await this.storage.keys()) {
        const entry = byPath.get(path) ?? { count: 0, latest: 0 };
        byPath.set(path, { count: entry.count + 1, latest: Math.max(entry.latest, time) });
      }
      return [...byPath]
        .map(([path, entry]) => ({ path, ...entry, exists: this.vault.getFile(path) !== null }))
        .sort((a, b) => b.latest - a.latest || a.path.localeCompare(b.path));
    }, []);
  }

  /** Snapshots einer Datei, der neueste zuerst. */
  list(path: string): Promise<Snapshot[]> {
    return this.enqueue(async () => (await this.storage.list(path)).reverse(), []);
  }

  /** Entfernt Snapshots, die älter als die Aufbewahrungsfrist sind; liefert ihre Zahl. */
  prune(): Promise<number> {
    return this.enqueue(async () => {
      const limit = this.now() - this.settings().keepDays * DAY_MS;
      const old = (await this.storage.keys()).filter((key) => key.time < limit);
      if (old.length === 0) return 0;
      await this.storage.remove(old);
      this.events.emit();
      return old.length;
    }, 0);
  }

  /** Speichert alle gemerkten Änderungen, ohne auf das Ende des Abstands zu warten. */
  flush(): Promise<void> {
    return this.enqueue(async () => {
      for (const path of [...this.pending.keys()]) await this.storePending(path);
    }, undefined);
  }

  /** Erfüllt sich, wenn alle angefangenen Vorgänge fertig sind. */
  async whenIdle(): Promise<void> {
    await this.queue;
  }

  /** Meldet sich vom Vault ab, speichert Gemerktes und schließt die Ablage. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.unsubscribe();
    const flushed = this.flush();
    this.disposed = true;
    await flushed;
    this.storage.close();
  }

  private follow(event: VaultEvent): void {
    const entry = event.entry;
    if (!('extension' in entry)) return;
    if (event.type === 'modify') this.changed(entry);
    else if (event.type === 'delete') {
      const path = entry.path;
      void this.enqueue(() => this.storePending(path), undefined);
    } else if (event.type === 'rename') {
      const to = entry.path;
      void this.enqueue(() => this.move(event.oldPath, to), undefined);
    }
  }

  private changed(file: VaultFile): void {
    const path = file.path;
    if (!this.covers(path)) return;
    // Sofort lesen: Bis die Warteschlange drankommt, kann die Datei schon weg sein.
    const read = this.vault.cachedRead(file);
    read.catch(() => undefined);
    void this.enqueue(async () => {
      const data = await read;
      const pending = this.pending.get(path);
      if (pending) {
        pending.data = data;
        return;
      }
      const latest = await this.storage.latest(path);
      const wait = latest
        ? latest.time + this.settings().intervalMinutes * MINUTE_MS - this.now()
        : 0;
      if (wait <= 0) {
        await this.store(path, data);
        return;
      }
      const timer = setTimeout(
        () => void this.enqueue(() => this.storePending(path), undefined),
        wait,
      );
      this.pending.set(path, { data, timer });
    }, undefined);
  }

  private drop(path: string): Pending | null {
    const pending = this.pending.get(path) ?? null;
    if (pending) clearTimeout(pending.timer);
    this.pending.delete(path);
    return pending;
  }

  private async storePending(path: string): Promise<void> {
    const pending = this.drop(path);
    if (pending) await this.store(path, pending.data);
  }

  private async store(path: string, data: string): Promise<boolean> {
    if (data.length > MAX_SNAPSHOT_LENGTH) return false;
    const latest = await this.storage.latest(path);
    if (latest?.data === data) return false;
    // Zwei Stände in derselben Millisekunde sollen sich nicht ersetzen.
    const time = latest ? Math.max(this.now(), latest.time + 1) : this.now();
    await this.storage.put({ path, time, data });
    this.events.emit();
    return true;
  }

  private async move(from: string, to: string): Promise<void> {
    await this.storePending(from);
    const snapshots = await this.storage.list(from);
    if (snapshots.length === 0) return;
    const taken = new Set((await this.storage.list(to)).map((snapshot) => snapshot.time));
    for (const snapshot of snapshots) {
      let time = snapshot.time;
      while (taken.has(time)) time++;
      taken.add(time);
      await this.storage.put({ path: to, time, data: snapshot.data });
    }
    await this.storage.remove(snapshots);
    this.events.emit();
  }

  /** Führt Zugriffe auf die Ablage nacheinander aus; Fehler gehen an `onError`. */
  private enqueue<T>(task: () => Promise<T>, fallback: T): Promise<T> {
    if (this.disposed) return Promise.resolve(fallback);
    const result = this.queue.then(task).catch((error: unknown) => {
      this.onError(error);
      return fallback;
    });
    this.queue = result;
    return result;
  }
}
