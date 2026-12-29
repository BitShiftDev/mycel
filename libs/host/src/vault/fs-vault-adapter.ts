import { t } from '@mycel/i18n';
import { normalizePath, type VaultAdapter, type VaultEntryStat } from '@mycel/core';
import { lstat, mkdir, open, readdir, readFile, realpath, rename, stat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { isTemporaryName, writeAtomic } from './atomic-write';
import type { CreationTimes } from './creation-times';
import { decodeText, hasUtf8Mark, withUtf8Mark } from './decode-text';
import { isInside } from './is-inside';

export interface FsVaultAdapterOptions {
  /**
   * Verschiebt eine Datei oder einen Ordner in den Papierkorb des Systems, in Electron
   * `shell.trashItem`. Endgültiges Löschen gibt es im Adapter bewusst nicht.
   */
  readonly trash: (absolutePath: string) => Promise<void>;
  /** Hält fest, wann Dateien entstanden sind, denn der Austausch beim Schreiben verliert das. */
  readonly creationTimes?: CreationTimes | undefined;
}

/** Es gibt nichts unter dem Pfad; `ELOOP` heißt, dass ein Link nur auf sich selbst zeigt. */
const MISSING = ['ENOENT', 'ENOTDIR', 'ELOOP'];

/** Fehlercode von Node, falls vorhanden. */
function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/** Ob es den Eintrag gibt, auch als toten Link; was sich nicht prüfen lässt, gilt als vorhanden. */
async function exists(absolutePath: string): Promise<boolean> {
  try {
    await lstat(absolutePath);
    return true;
  } catch (error) {
    return !MISSING.includes(codeOf(error) ?? '');
  }
}

async function startsWithMark(file: string): Promise<boolean> {
  const handle = await open(file, 'r').catch(() => null);
  if (!handle) return false;
  try {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(3), 0, 3, 0);
    return hasUtf8Mark(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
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
  /**
   * Name auf der Festplatte je Vault-Pfad, wo {@link normalizePath} ihn verändert: zerlegte Umlaute
   * aus ZIP-Dateien vom Mac, geschützte Leerzeichen. Das Vault-Modell kennt nur den normalisierten
   * Pfad, und auf den meisten Dateisystemen ist das ein anderer Name.
   */
  private readonly diskNames = new Map<string, string>();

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
      normalized === '/' ? this.root : path.join(this.root, ...this.namesOnDisk(normalized));
    const relative = path.relative(this.root, absolute);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(t('files.pathOutsideVault', { path: normalized }));
    }
    return absolute;
  }

  /** Die Bestandteile eines normalisierten Pfads, wie sie nach heutigem Wissen heißen. */
  private namesOnDisk(normalized: string): string[] {
    const names = normalized.split('/');
    if (this.diskNames.size === 0) return names;
    let prefix = '';
    return names.map((name) => {
      prefix = prefix === '' ? name : `${prefix}/${name}`;
      return this.diskNames.get(prefix) ?? name;
    });
  }

  /**
   * Wie {@link resolve}, sieht aber nach, wenn es den Pfad nicht gibt: Ein anderes Programm kann ihn
   * eben erst unter einem Namen angelegt haben, den das Vault-Modell anders schreibt.
   */
  private async locate(vaultPath: string): Promise<string> {
    const normalized = normalizePath(vaultPath);
    const absolute = this.resolve(normalized);
    // Reines ASCII ohne Leerzeichen lässt sich nicht anders schreiben.
    if (!/[^!-~]/.test(normalized) || (await exists(absolute))) return absolute;
    const names = normalized.split('/');
    for (let count = 1; count <= names.length; count++) {
      const entry = names.slice(0, count).join('/');
      if (await exists(this.resolve(entry))) continue;
      this.diskNames.delete(entry);
      const folder = path.dirname(this.resolve(entry));
      const siblings = await readdir(folder).catch(() => []);
      const name = siblings.sort().find((sibling) => normalizePath(sibling) === names[count - 1]);
      if (name === undefined) break;
      if (name !== names[count - 1]) this.diskNames.set(entry, name);
    }
    return this.resolve(normalized);
  }

  /** Vergisst oder verschiebt die Namen eines Eintrags und von allem darin. */
  private moveDiskNames(from: string, to: string | null): void {
    for (const [entry, name] of [...this.diskNames]) {
      if (entry !== from && !entry.startsWith(`${from}/`)) continue;
      this.diskNames.delete(entry);
      if (to !== null && entry !== from) this.diskNames.set(to + entry.slice(from.length), name);
    }
  }

  /** Vault-relativer, normalisierter Pfad für einen absoluten Pfad im Vault. */
  toVaultPath(absolutePath: string): string {
    return normalizePath(path.relative(this.root, absolutePath).split(path.sep).join('/'));
  }

  async read(vaultPath: string): Promise<string> {
    return this.withMissing(vaultPath, 'file', async (file) => decodeText(await readFile(file)));
  }

  async readBinary(vaultPath: string): Promise<ArrayBuffer> {
    const buffer = await this.withMissing(vaultPath, 'file', (file) => readFile(file));
    return buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer;
  }

  /** Schreibt UTF-8; eine Startmarke, mit der die Datei bisher begann, bleibt. */
  async write(vaultPath: string, data: string): Promise<void> {
    const file = await this.locate(vaultPath);
    await mkdir(path.dirname(file), { recursive: true });
    await this.replace(file, (await startsWithMark(file)) ? withUtf8Mark(data) : data);
  }

  async writeBinary(vaultPath: string, data: ArrayBuffer): Promise<void> {
    const file = await this.locate(vaultPath);
    await mkdir(path.dirname(file), { recursive: true });
    await this.replace(file, new Uint8Array(data));
  }

  private async replace(file: string, data: string | Uint8Array): Promise<void> {
    const replaced = await writeAtomic(file, data);
    if (replaced) await this.options.creationTimes?.carryOver(replaced.before, replaced.after);
  }

  /** Fragt erst direkt: Beim Öffnen eines Vaults gibt es fast jeden Pfad, und jede Frage kostet. */
  private async entryOf(vaultPath: string): Promise<Stats> {
    const absolute = this.resolve(vaultPath);
    try {
      return await stat(absolute);
    } catch (error) {
      if (!MISSING.includes(codeOf(error) ?? '')) throw error;
      const located = await this.locate(vaultPath);
      if (located === absolute) throw error;
      return stat(located);
    }
  }

  async stat(vaultPath: string): Promise<VaultEntryStat | null> {
    try {
      const entry = await this.entryOf(vaultPath);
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
      if (MISSING.includes(codeOf(error) ?? '')) return null;
      throw error;
    }
  }

  /**
   * Übergeht, was sich nicht öffnen lässt: tote Links, Links auf einen Ordner, in dem sie selbst
   * liegen (der Vault hätte sonst kein Ende), und unter Linux erlaubte Namen mit Backslash.
   */
  async list(folder: string): Promise<{ readonly files: string[]; readonly folders: string[] }> {
    const normalized = normalizePath(folder);
    const entries = await this.withMissing(normalized, 'folder', (absolute) =>
      readdir(absolute, { withFileTypes: true }),
    );
    const prefix = normalized === '/' ? '' : `${normalized}/`;
    const names = new Set(entries.map((entry) => entry.name));
    const files: string[] = [];
    const folders: string[] = [];
    const seen = new Set<string>();
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const name = normalizePath(entry.name);
      if (isTemporaryName(entry.name) || name.includes('/')) continue;
      const child = prefix + name;
      if (name === entry.name) this.diskNames.delete(child);
      else {
        // Zwei Namen, die sich nur in der Schreibweise unterscheiden: Es gilt der übliche.
        if (names.has(name) || seen.has(child)) continue;
        this.diskNames.set(child, entry.name);
      }
      seen.add(child);
      const type = entry.isSymbolicLink()
        ? await this.linkedType(normalized, child)
        : entry.isDirectory()
          ? 'folder'
          : entry.isFile()
            ? 'file'
            : null;
      if (type === 'folder') folders.push(child);
      else if (type === 'file') files.push(child);
    }
    return { files: files.sort(), folders: folders.sort() };
  }

  /** Symbolische Links zählen als das, worauf sie zeigen; `null`, wenn sie zu übergehen sind. */
  private async linkedType(folder: string, link: string): Promise<'file' | 'folder' | null> {
    try {
      const entry = await stat(this.resolve(link));
      if (!entry.isDirectory()) return 'file';
      const target = await realpath(this.resolve(link));
      const parents = folder === '/' ? [] : folder.split('/');
      for (let count = 0; count <= parents.length; count++) {
        const parent = await realpath(this.resolve(parents.slice(0, count).join('/')));
        if (parent === target || isInside(target, parent)) return null;
      }
      return 'folder';
    } catch {
      return null;
    }
  }

  async mkdir(vaultPath: string): Promise<void> {
    await mkdir(await this.locate(vaultPath), { recursive: true });
  }

  async rename(from: string, to: string): Promise<void> {
    const source = normalizePath(from);
    const target = normalizePath(to);
    if (source === '/') throw new Error(t('files.rootNotRenamable'));
    if (!(await this.stat(source))) throw new Error(t('files.missing', { path: source }));
    const sourcePath = this.resolve(source);
    const targetPath = await this.locate(target);
    if ((await this.stat(target)) && !(await this.isSameEntry(source, target))) {
      throw new Error(t('files.targetExists', { path: target }));
    }
    await mkdir(path.dirname(targetPath), { recursive: true });
    await rename(sourcePath, targetPath);
    this.moveDiskNames(source, target);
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
      throw new Error(t('files.missing', { path: normalized }));
    }
    await this.options.trash(this.resolve(normalized));
    this.moveDiskNames(normalized, null);
  }

  /** Führt `action` aus und übersetzt „nicht gefunden“ in eine Meldung mit Vault-Pfad. */
  private async withMissing<T>(
    vaultPath: string,
    kind: 'file' | 'folder',
    action: (absolutePath: string) => Promise<T>,
  ): Promise<T> {
    const normalized = normalizePath(vaultPath);
    try {
      return await action(await this.locate(normalized));
    } catch (error) {
      if (codeOf(error) === 'ENOENT') {
        throw new Error(
          kind === 'file'
            ? t('files.fileMissing', { path: normalized })
            : t('files.folderMissing', { path: normalized }),
        );
      }
      throw error;
    }
  }
}
