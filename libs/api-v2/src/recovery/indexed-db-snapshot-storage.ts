import type { Snapshot, SnapshotKey, SnapshotStorage } from '@mycel/core';
import { t } from '@mycel/i18n';

const STORE = 'snapshots';
const BY_PATH = 'path';

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(t('fileRecovery.requestFailed')));
  });
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(transaction.error ?? new Error(t('fileRecovery.transactionAborted')));
    transaction.oncomplete = () => resolve();
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
}

/**
 * Snapshots in IndexedDB, also im Profil der App und außerhalb des Vaults (siehe
 * {@link SnapshotStorage}). Je Vault eine eigene Datenbank; ein Datensatz je Snapshot, damit die
 * Übersicht nur Schlüssel lesen muss.
 */
export class IndexedDbSnapshotStorage implements SnapshotStorage {
  private database: Promise<IDBDatabase> | null = null;
  private closed = false;

  constructor(
    private readonly factory: IDBFactory,
    private readonly name: string,
  ) {}

  async keys(): Promise<SnapshotKey[]> {
    const keys = await result((await this.store('readonly')).getAllKeys());
    return (keys as [string, number][]).map(([path, time]) => ({ path, time }));
  }

  async list(path: string): Promise<Snapshot[]> {
    const index = (await this.store('readonly')).index(BY_PATH);
    const snapshots = (await result(index.getAll(path))) as Snapshot[];
    return snapshots.sort((a, b) => a.time - b.time);
  }

  async latest(path: string): Promise<Snapshot | null> {
    const index = (await this.store('readonly')).index(BY_PATH);
    // Rückwärts: Bei gleichem Indexwert kommt der größte Primärschlüssel, also der neueste, zuerst.
    const cursor = await result(index.openCursor(path, 'prev'));
    return cursor ? (cursor.value as Snapshot) : null;
  }

  async put({ path, time, data }: Snapshot): Promise<void> {
    const store = await this.store('readwrite');
    store.put({ path, time, data });
    await done(store.transaction);
  }

  async remove(keys: readonly SnapshotKey[]): Promise<void> {
    if (keys.length === 0) return;
    const store = await this.store('readwrite');
    for (const { path, time } of keys) store.delete([path, time]);
    await done(store.transaction);
  }

  close(): void {
    this.closed = true;
    void this.database?.then((database) => database.close()).catch(() => undefined);
    this.database = null;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    if (this.closed) throw new Error(t('fileRecovery.storageClosed'));
    this.database ??= this.openDatabase();
    return (await this.database).transaction(STORE, mode).objectStore(STORE);
  }

  private openDatabase(): Promise<IDBDatabase> {
    const request = this.factory.open(this.name, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: ['path', 'time'] });
      store.createIndex(BY_PATH, 'path');
    };
    return result(request);
  }
}
