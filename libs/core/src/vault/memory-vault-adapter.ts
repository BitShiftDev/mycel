import { t } from '@mycel/i18n';
import { normalizePath } from './normalize-path';
import type { VaultAdapter, VaultEntryStat } from './vault-adapter';

interface MemoryFile {
  data: string | ArrayBuffer;
  ctime: number;
  mtime: number;
}

/** Elternordner eines normalisierten Pfads; der Stamm ist `/`. */
function parentOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '/' : path.slice(0, index);
}

/**
 * {@link VaultAdapter} im Arbeitsspeicher: für Tests und als Referenz für das erwartete Verhalten
 * der Desktop-Implementierung. Ordner entstehen beim Schreiben automatisch.
 */
export class MemoryVaultAdapter implements VaultAdapter {
  private readonly files = new Map<string, MemoryFile>();
  private readonly folders = new Set<string>(['/']);
  /** Pfade, die `trash()` entfernt hat, in Reihenfolge. */
  readonly trashed: string[] = [];

  constructor(
    initial: Record<string, string> = {},
    private readonly now: () => number = Date.now,
  ) {
    for (const [path, data] of Object.entries(initial)) this.put(normalizePath(path), data);
  }

  async read(path: string): Promise<string> {
    const data = this.file(path).data;
    return typeof data === 'string' ? data : new TextDecoder().decode(data);
  }

  async readBinary(path: string): Promise<ArrayBuffer> {
    const data = this.file(path).data;
    return typeof data === 'string' ? new TextEncoder().encode(data).buffer : data.slice(0);
  }

  async write(path: string, data: string): Promise<void> {
    this.put(normalizePath(path), data);
  }

  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    this.put(normalizePath(path), data.slice(0));
  }

  async stat(path: string): Promise<VaultEntryStat | null> {
    const normalized = normalizePath(path);
    const file = this.files.get(normalized);
    if (file) {
      const size =
        typeof file.data === 'string'
          ? new TextEncoder().encode(file.data).byteLength
          : file.data.byteLength;
      return { type: 'file', size, ctime: file.ctime, mtime: file.mtime };
    }
    return this.folders.has(normalized) ? { type: 'folder', size: 0, ctime: 0, mtime: 0 } : null;
  }

  async list(folder: string): Promise<{ readonly files: string[]; readonly folders: string[] }> {
    const normalized = normalizePath(folder);
    if (!this.folders.has(normalized))
      throw new Error(t('files.folderMissing', { path: normalized }));
    return {
      files: [...this.files.keys()].filter((path) => parentOf(path) === normalized).sort(),
      folders: [...this.folders]
        .filter((path) => path !== '/' && parentOf(path) === normalized)
        .sort(),
    };
  }

  async mkdir(path: string): Promise<void> {
    this.ensureFolder(normalizePath(path));
  }

  async rename(from: string, to: string): Promise<void> {
    const source = normalizePath(from);
    const target = normalizePath(to);
    if (await this.stat(target)) throw new Error(t('files.targetExists', { path: target }));

    const file = this.files.get(source);
    if (file) {
      this.files.delete(source);
      this.ensureFolder(parentOf(target));
      this.files.set(target, file);
      return;
    }
    if (!this.folders.has(source) || source === '/')
      throw new Error(t('files.missing', { path: source }));

    const move = (path: string) => target + path.slice(source.length);
    const inside = (path: string) => path === source || path.startsWith(`${source}/`);
    for (const path of [...this.folders].filter(inside)) {
      this.folders.delete(path);
      this.folders.add(move(path));
    }
    for (const [path, entry] of [...this.files].filter(([path]) => inside(path))) {
      this.files.delete(path);
      this.files.set(move(path), entry);
    }
    this.ensureFolder(parentOf(target));
  }

  async trash(path: string): Promise<void> {
    const normalized = normalizePath(path);
    if (!(await this.stat(normalized)) || normalized === '/')
      throw new Error(t('files.missing', { path: normalized }));
    const inside = (entry: string) => entry === normalized || entry.startsWith(`${normalized}/`);
    for (const file of [...this.files.keys()].filter(inside)) this.files.delete(file);
    for (const folder of [...this.folders].filter(inside)) this.folders.delete(folder);
    this.trashed.push(normalized);
  }

  private file(path: string): MemoryFile {
    const normalized = normalizePath(path);
    const file = this.files.get(normalized);
    if (!file) throw new Error(t('files.fileMissing', { path: normalized }));
    return file;
  }

  private put(path: string, data: string | ArrayBuffer): void {
    if (this.folders.has(path)) throw new Error(t('files.isFolderShort', { path }));
    const time = this.now();
    const existing = this.files.get(path);
    this.ensureFolder(parentOf(path));
    this.files.set(path, { data, ctime: existing?.ctime ?? time, mtime: time });
  }

  private ensureFolder(path: string): void {
    for (let current = path; !this.folders.has(current); current = parentOf(current)) {
      if (this.files.has(current)) throw new Error(t('files.isFile', { path: current }));
      this.folders.add(current);
    }
  }
}
