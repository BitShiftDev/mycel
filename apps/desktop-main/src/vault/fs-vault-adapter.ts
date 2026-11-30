import { normalizePath, type VaultAdapter, type VaultEntryStat } from '@mycel/core';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface FsVaultAdapterOptions {
  /**
   * Verschiebt eine Datei oder einen Ordner in den Papierkorb des Systems, in Electron
   * `shell.trashItem`. Endgültiges Löschen gibt es im Adapter bewusst nicht.
   */
  readonly trash: (absolutePath: string) => Promise<void>;
}

/** Fehlercode von Node, falls vorhanden. */
function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/**
 * {@link VaultAdapter} auf dem echten Dateisystem, läuft im Main-Prozess (Bauplan 5: Node `fs`).
 * Verhält sich wie `MemoryVaultAdapter` aus `@mycel/core`: vault-relative Pfade, Ordner entstehen
 * beim Schreiben, `trash` statt Löschen. Pfade, die aus dem Vault herausführen, werden abgelehnt.
 */
export class FsVaultAdapter implements VaultAdapter {
  readonly root: string;

  constructor(
    root: string,
    private readonly options: FsVaultAdapterOptions,
  ) {
    this.root = path.resolve(root);
  }

  /** Absoluter Pfad auf der Festplatte für einen vault-relativen Pfad. */
  resolve(vaultPath: string): string {
    const normalized = normalizePath(vaultPath);
    const absolute =
      normalized === '/' ? this.root : path.join(this.root, ...normalized.split('/'));
    const relative = path.relative(this.root, absolute);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Pfad "${normalized}" liegt außerhalb des Vaults.`);
    }
    return absolute;
  }

  /** Vault-relativer, normalisierter Pfad für einen absoluten Pfad im Vault. */
  toVaultPath(absolutePath: string): string {
    return normalizePath(path.relative(this.root, absolutePath).split(path.sep).join('/'));
  }

  async read(vaultPath: string): Promise<string> {
    return this.withMissing(vaultPath, 'Datei', (file) => readFile(file, 'utf8'));
  }

  async readBinary(vaultPath: string): Promise<ArrayBuffer> {
    const buffer = await this.withMissing(vaultPath, 'Datei', (file) => readFile(file));
    return buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer;
  }

  async write(vaultPath: string, data: string): Promise<void> {
    const file = this.resolve(vaultPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data, 'utf8');
  }

  async writeBinary(vaultPath: string, data: ArrayBuffer): Promise<void> {
    const file = this.resolve(vaultPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, new Uint8Array(data));
  }

  async stat(vaultPath: string): Promise<VaultEntryStat | null> {
    try {
      const entry = await stat(this.resolve(vaultPath));
      const isFolder = entry.isDirectory();
      return {
        type: isFolder ? 'folder' : 'file',
        size: isFolder ? 0 : entry.size,
        // Manche Linux-Dateisysteme kennen keine Erstellungszeit und melden 0.
        ctime: entry.birthtimeMs || entry.ctimeMs,
        mtime: entry.mtimeMs,
      };
    } catch (error) {
      if (codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR') return null;
      throw error;
    }
  }

  async list(folder: string): Promise<{ readonly files: string[]; readonly folders: string[] }> {
    const normalized = normalizePath(folder);
    const absolute = this.resolve(normalized);
    const entries = await this.withMissing(normalized, 'Ordner', () =>
      readdir(absolute, { withFileTypes: true }),
    );
    const prefix = normalized === '/' ? '' : `${normalized}/`;
    const files: string[] = [];
    const folders: string[] = [];
    for (const entry of entries) {
      const child = normalizePath(prefix + entry.name);
      // Symbolische Links zählen als das, worauf sie zeigen; tote Links fallen weg.
      const isFolder = entry.isSymbolicLink()
        ? (await this.stat(child))?.type === 'folder'
        : entry.isDirectory();
      if (isFolder) folders.push(child);
      else if (entry.isFile() || (entry.isSymbolicLink() && (await this.stat(child)))) {
        files.push(child);
      }
    }
    return { files: files.sort(), folders: folders.sort() };
  }

  async mkdir(vaultPath: string): Promise<void> {
    await mkdir(this.resolve(vaultPath), { recursive: true });
  }

  async rename(from: string, to: string): Promise<void> {
    const source = normalizePath(from);
    const target = normalizePath(to);
    if (source === '/') throw new Error('Der Vault-Stamm lässt sich nicht umbenennen.');
    if (!(await this.stat(source))) throw new Error(`"${source}" fehlt.`);
    if (await this.stat(target)) throw new Error(`Ziel "${target}" existiert bereits.`);
    const targetPath = this.resolve(target);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await rename(this.resolve(source), targetPath);
  }

  async trash(vaultPath: string): Promise<void> {
    const normalized = normalizePath(vaultPath);
    if (normalized === '/' || !(await this.stat(normalized))) {
      throw new Error(`"${normalized}" fehlt.`);
    }
    await this.options.trash(this.resolve(normalized));
  }

  /** Führt `action` aus und übersetzt „nicht gefunden“ in eine Meldung mit Vault-Pfad. */
  private async withMissing<T>(
    vaultPath: string,
    kind: 'Datei' | 'Ordner',
    action: (absolutePath: string) => Promise<T>,
  ): Promise<T> {
    const normalized = normalizePath(vaultPath);
    try {
      return await action(this.resolve(normalized));
    } catch (error) {
      if (codeOf(error) === 'ENOENT') throw new Error(`${kind} "${normalized}" fehlt.`);
      throw error;
    }
  }
}
