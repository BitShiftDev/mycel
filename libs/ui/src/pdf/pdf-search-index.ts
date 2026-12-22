import type { Disposable } from '@mycel/api-v2';
import { isPdf, VaultFile, type Vault, type VaultSearch } from '@mycel/core';
import type { PdfTextStore } from './pdf-text-store';

/** Größere Dateien sind fast immer Scans ohne Text und belegten beim Lesen zu viel Speicher. */
const MAX_BYTES = 150_000_000;

export interface PdfSearchIndexOptions {
  readonly vault: Vault;
  readonly search: Pick<VaultSearch, 'setPages'>;
  /** Ohne ihn (etwa bei gesperrtem Profil) liest jeder Start die PDFs neu. */
  readonly store: PdfTextStore | null;
  /** Liest den Text; `null`, wenn sich die Datei nicht lesen lässt. */
  readonly read: (
    data: ArrayBuffer,
    isCancelled: () => boolean,
  ) => Promise<readonly string[] | null>;
  /** Wartet zwischen zwei Dateien, bis die App nichts Dringendes zu tun hat. */
  readonly idle: () => Promise<void>;
  /** Meldet jeden neuen Text und wie viele Dateien noch warten. */
  readonly onProgress: (waiting: number) => void;
  readonly onError: (error: unknown) => void;
}

/**
 * Liest die PDFs des Vaults im Hintergrund für die Volltextsuche, eins nach dem anderen, und folgt
 * danach neuen und geänderten Dateien. Was schon einmal gelesen wurde, kommt aus dem
 * Zwischenspeicher.
 */
export class PdfSearchIndex implements Disposable {
  private readonly waiting = new Set<VaultFile>();
  private readonly stop: () => void;
  private ready = false;
  private running: Promise<void> | null = null;
  private disposed = false;

  constructor(private readonly options: PdfSearchIndexOptions) {
    const { vault } = options;
    this.stop = vault.on((event) => {
      const { entry } = event;
      if (!(entry instanceof VaultFile)) return;
      if (event.type === 'delete' || !isPdf(entry)) this.waiting.delete(entry);
      else this.waiting.add(entry);
      if (event.type === 'delete' && isPdf(entry)) void this.forget([entry.path]);
      if (event.type === 'rename') void this.forget([event.oldPath]);
      this.run();
    });
  }

  /** Übernimmt, was schon gelesen ist, und liest den Rest. Erfüllt sich, wenn alles durch ist. */
  async start(): Promise<void> {
    const { vault, search, store } = this.options;
    const known = (await store?.load().catch(this.options.onError)) ?? new Map();
    if (this.disposed) return;
    for (const file of vault.files().filter(isPdf)) {
      const text = known.get(file.path);
      known.delete(file.path);
      if (text?.mtime === file.stat.mtime && text.size === file.stat.size) {
        search.setPages(file, text.pages);
        this.waiting.delete(file);
      } else {
        this.waiting.add(file);
      }
    }
    void this.forget([...known.keys()]);
    this.ready = true;
    this.options.onProgress(this.waiting.size);
    this.run();
    await this.whenIdle();
  }

  async whenIdle(): Promise<void> {
    while (this.running) await this.running;
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.waiting.clear();
    this.options.store?.close();
  }

  private run(): void {
    if (!this.ready || this.running || this.disposed || this.waiting.size === 0) return;
    this.running = this.work()
      // PDF.js selbst fehlt: Weitere Versuche scheiterten genauso.
      .catch((error: unknown) => {
        this.waiting.clear();
        this.options.onError(error);
      })
      .finally(() => {
        this.running = null;
        if (!this.disposed) this.options.onProgress(this.waiting.size);
        this.run();
      });
  }

  private async work(): Promise<void> {
    for (const file of this.waiting) {
      await this.options.idle();
      if (this.disposed) return;
      // Erst nach dem Warten: Bis dahin kann sich die Datei noch geändert haben.
      if (!this.waiting.delete(file)) continue;
      await this.index(file);
      if (this.disposed) return;
      this.options.onProgress(this.waiting.size);
    }
  }

  private async index(file: VaultFile): Promise<void> {
    const { vault, search, store, read, onError } = this.options;
    const { path } = file;
    const { mtime, size } = file.stat;
    let pages: readonly string[] = [];
    if (size <= MAX_BYTES) {
      const data = await vault.readBinary(file).catch(() => null);
      // Gerade gelöscht oder gesperrt: Der nächste Start versucht es wieder.
      if (!data) return;
      pages = (await read(data, () => this.disposed)) ?? [];
    }
    // Inzwischen geändert oder verschoben: Dann wartet die Datei schon wieder.
    if (this.disposed || this.waiting.has(file) || file.path !== path) return;
    search.setPages(file, pages);
    await store?.save(path, { mtime, size, pages }).catch(onError);
  }

  private async forget(paths: readonly string[]): Promise<void> {
    await this.options.store?.delete(paths).catch(this.options.onError);
  }
}
