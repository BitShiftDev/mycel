import { normalizePath, type VaultAdapter } from '@mycel/api-v2';
import { notSupported } from '../api/not-supported';

/** Metadaten eines Eintrags, Form wie `Stat` in `obsidian.d.ts`. */
export interface Stat {
  type: 'file' | 'folder';
  ctime: number;
  mtime: number;
  size: number;
}

/** Inhalt eines Ordners, Form wie `ListedFiles` in `obsidian.d.ts`. */
export interface ListedFiles {
  files: string[];
  folders: string[];
}

/**
 * Schreiboptionen, Form wie `DataWriteOptions` in `obsidian.d.ts`. Mycel übernimmt die Zeiten
 * noch nicht; der Adapter im Main-Prozess setzt sie beim Schreiben selbst.
 */
export interface DataWriteOptions {
  ctime?: number;
  mtime?: number;
}

/** Zugriff auf die Dateien des Vaults ohne das Modell, wie `DataAdapter` in `obsidian.d.ts`. */
export interface DataAdapter {
  getName(): string;
  exists(normalizedPath: string, sensitive?: boolean): Promise<boolean>;
  stat(normalizedPath: string): Promise<Stat | null>;
  list(normalizedPath: string): Promise<ListedFiles>;
  read(normalizedPath: string): Promise<string>;
  readBinary(normalizedPath: string): Promise<ArrayBuffer>;
  write(normalizedPath: string, data: string, options?: DataWriteOptions): Promise<void>;
  writeBinary(normalizedPath: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void>;
  append(normalizedPath: string, data: string, options?: DataWriteOptions): Promise<void>;
  appendBinary(
    normalizedPath: string,
    data: ArrayBuffer,
    options?: DataWriteOptions,
  ): Promise<void>;
  process(
    normalizedPath: string,
    fn: (data: string) => string,
    options?: DataWriteOptions,
  ): Promise<string>;
  getResourcePath(normalizedPath: string): string;
  mkdir(normalizedPath: string): Promise<void>;
  trashSystem(normalizedPath: string): Promise<boolean>;
  trashLocal(normalizedPath: string): Promise<void>;
  rmdir(normalizedPath: string, recursive: boolean): Promise<void>;
  remove(normalizedPath: string): Promise<void>;
  rename(normalizedPath: string, normalizedNewPath: string): Promise<void>;
  copy(normalizedPath: string, normalizedNewPath: string): Promise<void>;
}

/** Ordner für `trashLocal`, wie in der Beschreibung von `DataAdapter.trashLocal`. */
const LOCAL_TRASH = '.trash';

function concat(a: ArrayBuffer, b: ArrayBuffer): ArrayBuffer {
  const result = new Uint8Array(a.byteLength + b.byteLength);
  result.set(new Uint8Array(a), 0);
  result.set(new Uint8Array(b), a.byteLength);
  return result.buffer;
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * Der Adapter der Desktop-App, wie `FileSystemAdapter` in `obsidian.d.ts` (Bauplan 6.2, Stufe 1).
 * Plugins prüfen `adapter instanceof FileSystemAdapter`, um an den Pfad auf der Festplatte zu
 * kommen.
 *
 * Er reicht alles an den {@link VaultAdapter} des Main-Prozesses weiter, am Vault-Modell vorbei:
 * Änderungen erreichen das Modell über den Watcher, wie bei direktem Dateizugriff. Endgültig
 * gelöscht wird nie; `remove` und `rmdir` verschieben in den Papierkorb des Systems, weil der
 * Adapter im Main-Prozess kein Löschen kennt (Bauplan 6.4).
 *
 * Fehlt ein Eintrag, trägt der Fehler `code: 'ENOENT'` wie bei Node: Plugins fangen genau das ab,
 * und über IPC geht der ursprüngliche Code verloren.
 */
export class FileSystemAdapter implements DataAdapter {
  readonly #adapter: VaultAdapter;
  readonly #name: string;
  readonly #basePath: string;

  constructor(adapter: VaultAdapter, name: string, basePath: string) {
    this.#adapter = adapter;
    this.#name = name;
    this.#basePath = basePath;
  }

  getName(): string {
    return this.#name;
  }

  /** Absoluter Pfad des Vault-Ordners auf der Festplatte. */
  getBasePath(): string {
    return this.#basePath;
  }

  /** Absoluter Pfad eines Eintrags auf der Festplatte. */
  getFullPath(normalizedPath: string): string {
    const path = normalizePath(normalizedPath);
    return path === '/' ? this.#basePath : `${this.#basePath}/${path}`;
  }

  /** `sensitive` wird ignoriert: Der Main-Prozess vergleicht so, wie das Dateisystem es tut. */
  async exists(normalizedPath: string, _sensitive?: boolean): Promise<boolean> {
    return (await this.#adapter.stat(normalizePath(normalizedPath))) !== null;
  }

  async stat(normalizedPath: string): Promise<Stat | null> {
    const stat = await this.#adapter.stat(normalizePath(normalizedPath));
    return stat && { type: stat.type, ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
  }

  async list(normalizedPath: string): Promise<ListedFiles> {
    const path = normalizePath(normalizedPath);
    const { files, folders } = await this.#existing(path, this.#adapter.list(path));
    return { files: [...files], folders: [...folders] };
  }

  read(normalizedPath: string): Promise<string> {
    const path = normalizePath(normalizedPath);
    return this.#existing(path, this.#adapter.read(path));
  }

  readBinary(normalizedPath: string): Promise<ArrayBuffer> {
    const path = normalizePath(normalizedPath);
    return this.#existing(path, this.#adapter.readBinary(path));
  }

  write(normalizedPath: string, data: string, _options?: DataWriteOptions): Promise<void> {
    return this.#adapter.write(normalizePath(normalizedPath), data);
  }

  writeBinary(
    normalizedPath: string,
    data: ArrayBuffer,
    _options?: DataWriteOptions,
  ): Promise<void> {
    return this.#adapter.writeBinary(normalizePath(normalizedPath), data);
  }

  async append(normalizedPath: string, data: string, _options?: DataWriteOptions): Promise<void> {
    const path = normalizePath(normalizedPath);
    const current = (await this.exists(path)) ? await this.#adapter.read(path) : '';
    await this.#adapter.write(path, current + data);
  }

  async appendBinary(
    normalizedPath: string,
    data: ArrayBuffer,
    _options?: DataWriteOptions,
  ): Promise<void> {
    const path = normalizePath(normalizedPath);
    const current = (await this.exists(path))
      ? await this.#adapter.readBinary(path)
      : new ArrayBuffer(0);
    await this.#adapter.writeBinary(path, concat(current, data));
  }

  async process(
    normalizedPath: string,
    fn: (data: string) => string,
    _options?: DataWriteOptions,
  ): Promise<string> {
    const path = normalizePath(normalizedPath);
    const data = fn(await this.#adapter.read(path));
    await this.#adapter.write(path, data);
    return data;
  }

  /** Braucht ein eigenes Protokoll im Main-Prozess; das fehlt noch (siehe Leseansicht). */
  getResourcePath(_normalizedPath: string): string {
    return notSupported('DataAdapter.getResourcePath');
  }

  mkdir(normalizedPath: string): Promise<void> {
    return this.#adapter.mkdir(normalizePath(normalizedPath));
  }

  async trashSystem(normalizedPath: string): Promise<boolean> {
    await this.remove(normalizedPath);
    return true;
  }

  /** Verschiebt nach `.trash/` im Vault; gibt es den Namen dort schon, mit Zähler. */
  async trashLocal(normalizedPath: string): Promise<void> {
    const path = normalizePath(normalizedPath);
    const name = nameOf(path);
    const dot = name.lastIndexOf('.');
    const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let target = `${LOCAL_TRASH}/${name}`;
    for (let n = 1; await this.exists(target); n++) {
      target = `${LOCAL_TRASH}/${base} ${n}${extension}`;
    }
    await this.rename(path, target);
  }

  async rmdir(normalizedPath: string, recursive: boolean): Promise<void> {
    const path = normalizePath(normalizedPath);
    if (!recursive) {
      const { files, folders } = await this.list(path);
      if (files.length + folders.length > 0) throw new Error(`Ordner "${path}" ist nicht leer.`);
    }
    await this.remove(path);
  }

  remove(normalizedPath: string): Promise<void> {
    const path = normalizePath(normalizedPath);
    return this.#existing(path, this.#adapter.trash(path));
  }

  rename(normalizedPath: string, normalizedNewPath: string): Promise<void> {
    const path = normalizePath(normalizedPath);
    return this.#existing(path, this.#adapter.rename(path, normalizePath(normalizedNewPath)));
  }

  /** Kopiert eine Datei; scheitert, wenn es das Ziel schon gibt. */
  async copy(normalizedPath: string, normalizedNewPath: string): Promise<void> {
    const target = normalizePath(normalizedNewPath);
    if (await this.exists(target)) throw new Error(`"${target}" existiert bereits.`);
    const data = await this.readBinary(normalizedPath);
    await this.#adapter.writeBinary(target, data);
  }

  /** Reicht `task` weiter; scheitert er, weil `path` fehlt, mit `code: 'ENOENT'`. */
  async #existing<T>(path: string, task: Promise<T>): Promise<T> {
    try {
      return await task;
    } catch (error) {
      if ((await this.#adapter.stat(path)) !== null) throw error;
      throw Object.assign(new Error(`ENOENT: "${path}" fehlt.`, { cause: error }), {
        code: 'ENOENT',
      });
    }
  }
}
