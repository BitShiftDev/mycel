import { normalizePath, type VaultAdapter, type VaultEntryStat } from '@mycel/core';
import { mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { isTemporaryName, writeAtomic } from './atomic-write';
import type { CreationTimes } from './creation-times';

export interface FsVaultAdapterOptions {
  /**
   * Verschiebt eine Datei oder einen Ordner in den Papierkorb des Systems, in Electron
   * `shell.trashItem`. Endgültiges Löschen gibt es im Adapter bewusst nicht.
   */
  readonly trash: (absolutePath: string) => Promise<void>;
  /** Hält fest, wann Dateien entstanden sind, denn der Austausch beim Schreiben verliert das. */
  readonly creationTimes?: CreationTimes | undefined;
}

/** Fehlercode von Node, falls vorhanden. */
function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/**
 * Ob `target` nur dasselbe Objekt wie `source` unter anderer Schreibweise ist. Auf Windows und
 * macOS unterscheidet das Dateisystem Groß- und Kleinschreibung nicht: `stat` findet unter dem
 * neuen Namen die Datei selbst, und das ist kein Zusammenstoß, sondern ein erlaubtes Umbenennen
 * (Bauplan 9.1, Punkt 6). Es zählt nur, wenn Kennung und Gerät übereinstimmen und der neue Name im
 * Ordner nicht schon genau so steht (sonst wären es zwei Einträge, etwa harte Links unter Linux).
 */
export function isCaseOnlyRename(
  source: string,
  target: string,
  sourceStat: Pick<Stats, 'dev' | 'ino'>,
  targetStat: Pick<Stats, 'dev' | 'ino'>,
  namesInTargetFolder: readonly string[],
): boolean {
  if (source === target || source.toLowerCase() !== target.toLowerCase()) return false;
  // Manche Dateisysteme (FAT) melden keine Kennung; dann entscheidet allein die Ordnerliste.
  const known = sourceStat.ino !== 0 && targetStat.ino !== 0;
  if (known && (sourceStat.dev !== targetStat.dev || sourceStat.ino !== targetStat.ino)) {
    return false;
  }
  return !namesInTargetFolder.includes(path.posix.basename(target));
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
    await this.replace(file, data);
  }

  async writeBinary(vaultPath: string, data: ArrayBuffer): Promise<void> {
    const file = this.resolve(vaultPath);
    await mkdir(path.dirname(file), { recursive: true });
    await this.replace(file, new Uint8Array(data));
  }

  private async replace(file: string, data: string | Uint8Array): Promise<void> {
    const replaced = await writeAtomic(file, data);
    if (replaced) await this.options.creationTimes?.carryOver(replaced.before, replaced.after);
  }

  async stat(vaultPath: string): Promise<VaultEntryStat | null> {
    try {
      const entry = await stat(this.resolve(vaultPath));
      const isFolder = entry.isDirectory();
      return {
        type: isFolder ? 'folder' : 'file',
        size: isFolder ? 0 : entry.size,
        // Manche Linux-Dateisysteme kennen keine Erstellungszeit und melden 0.
        ctime:
          (await this.options.creationTimes?.originalOf(entry)) ??
          (entry.birthtimeMs || entry.ctimeMs),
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
      if (isTemporaryName(entry.name)) continue;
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
    const sourcePath = this.resolve(source);
    const targetPath = this.resolve(target);
    if ((await this.stat(target)) && !(await this.isSameEntry(source, target))) {
      throw new Error(`Ziel "${target}" existiert bereits.`);
    }
    await mkdir(path.dirname(targetPath), { recursive: true });
    await rename(sourcePath, targetPath);
  }

  /** Ob `target` auf diesem Dateisystem nur eine andere Schreibweise von `source` ist. */
  private async isSameEntry(source: string, target: string): Promise<boolean> {
    if (source.toLowerCase() !== target.toLowerCase()) return false;
    const [sourceStat, targetStat, names] = await Promise.all([
      stat(this.resolve(source)),
      stat(this.resolve(target)),
      readdir(path.dirname(this.resolve(target))),
    ]);
    return isCaseOnlyRename(source, target, sourceStat, targetStat, names);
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
