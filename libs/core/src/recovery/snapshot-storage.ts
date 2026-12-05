/** Kennung eines Snapshots: Pfad der Datei im Vault und Zeitpunkt in Millisekunden. */
export interface SnapshotKey {
  readonly path: string;
  readonly time: number;
}

/** Ein gesicherter Stand einer Textdatei. */
export interface Snapshot extends SnapshotKey {
  readonly data: string;
}

/**
 * Ablage der Snapshots für die Dateiwiederherstellung (Bauplan 5, P4: file-recovery). Liegt
 * absichtlich außerhalb des Vaults: Snapshots sollen einen versehentlich gelöschten Ordner oder
 * einen missglückten Sync überstehen und weder Git noch Sync-Dienste füllen. In der App ist das
 * IndexedDB im Profil, in Tests der Arbeitsspeicher.
 */
export interface SnapshotStorage {
  /** Kennungen aller Snapshots, ohne die Texte zu laden. */
  keys(): Promise<SnapshotKey[]>;
  /** Alle Snapshots einer Datei, der älteste zuerst. */
  list(path: string): Promise<Snapshot[]>;
  latest(path: string): Promise<Snapshot | null>;
  /** Speichert einen Snapshot; gleiche Kennung ersetzt. */
  put(snapshot: Snapshot): Promise<void>;
  remove(keys: readonly SnapshotKey[]): Promise<void>;
  close(): void;
}

/** {@link SnapshotStorage} im Arbeitsspeicher, für Tests und als Referenz für das Verhalten. */
export class MemorySnapshotStorage implements SnapshotStorage {
  private readonly files = new Map<string, Map<number, string>>();

  async keys(): Promise<SnapshotKey[]> {
    return [...this.files].flatMap(([path, snapshots]) =>
      [...snapshots.keys()].map((time) => ({ path, time })),
    );
  }

  async list(path: string): Promise<Snapshot[]> {
    return [...(this.files.get(path) ?? [])]
      .map(([time, data]) => ({ path, time, data }))
      .sort((a, b) => a.time - b.time);
  }

  async latest(path: string): Promise<Snapshot | null> {
    return (await this.list(path)).at(-1) ?? null;
  }

  async put({ path, time, data }: Snapshot): Promise<void> {
    const snapshots = this.files.get(path) ?? new Map<number, string>();
    snapshots.set(time, data);
    this.files.set(path, snapshots);
  }

  async remove(keys: readonly SnapshotKey[]): Promise<void> {
    for (const { path, time } of keys) {
      const snapshots = this.files.get(path);
      snapshots?.delete(time);
      if (snapshots?.size === 0) this.files.delete(path);
    }
  }

  close(): void {
    // Nichts zu schließen.
  }
}
