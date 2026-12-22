/** Der gelesene Text eines PDF samt dem Stand der Datei, zu dem er gehört. */
export interface StoredPdfText {
  readonly mtime: number;
  readonly size: number;
  /** Je Seite ein Eintrag; leer, wenn sich die Datei nicht lesen lässt. */
  readonly pages: readonly string[];
}

/** Merkt sich den Text von PDFs über Neustarts hinweg, je Vault. */
export interface PdfTextStore {
  load(): Promise<Map<string, StoredPdfText>>;
  save(path: string, text: StoredPdfText): Promise<void>;
  delete(paths: readonly string[]): Promise<void>;
  close(): void;
}

const DATABASE = 'mycel-pdf-text';
const TEXTS = 'texts';

function done(request: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    request.oncomplete = () => resolve();
    request.onabort = request.onerror = () => reject(request.error);
  });
}

/**
 * {@link PdfTextStore} im Profil der App statt im Vault: Der Text ist nur Zwischenspeicher, und im
 * Vault käme er in jede Synchronisierung und jeden Git-Stand.
 */
export async function openPdfTextStore(
  factory: IDBFactory,
  vaultRoot: string,
): Promise<PdfTextStore> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TEXTS);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const all = IDBKeyRange.bound([vaultRoot], [vaultRoot, []]);
  return {
    async load() {
      const store = database.transaction(TEXTS).objectStore(TEXTS);
      const keys = store.getAllKeys(all);
      const values = store.getAll(all);
      await done(store.transaction);
      return new Map(
        keys.result.map((key, index) => [
          (key as [string, string])[1],
          values.result[index] as StoredPdfText,
        ]),
      );
    },
    async save(path, text) {
      const transaction = database.transaction(TEXTS, 'readwrite');
      transaction.objectStore(TEXTS).put(text, [vaultRoot, path]);
      await done(transaction);
    },
    async delete(paths) {
      if (paths.length === 0) return;
      const transaction = database.transaction(TEXTS, 'readwrite');
      for (const path of paths) transaction.objectStore(TEXTS).delete([vaultRoot, path]);
      await done(transaction);
    },
    close: () => database.close(),
  };
}
