import { normalizePath, resourceUrl, type VaultAdapter, type VaultChange } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { notSupported } from '../api/not-supported';

/** Was `FileSystemAdapter.readLocalFile` und `mkdir` von `fs/promises` brauchen. */
export interface LocalFiles {
  readFile(path: string): Promise<Uint8Array>;
  mkdir(path: string, options: { recursive: true }): Promise<unknown>;
}

/**
 * Dateien außerhalb des Vaults, beim Laden der Plugins über das native `require` gesetzt: Die
 * Schicht importiert Node nicht (Bauplan 4.1), Plugins haben ohnehin vollen Zugriff darauf.
 */
let localFiles: (() => LocalFiles) | null = null;

/** Node-Module für `adapter.fs`, `fsPromises` und `path`; wie {@link provideLocalFiles}. */
let nodeModules: ((id: string) => unknown) | null = null;

/** Setzt den Zugang zu Node-Modulen; `null` nimmt ihn zurück. */
export function provideNodeModules(load: ((id: string) => unknown) | null): void {
  nodeModules = load;
}

/** Setzt den Zugang für `readLocalFile` und `mkdir`; `null` nimmt ihn zurück. */
export function provideLocalFiles(files: (() => LocalFiles) | null): void {
  localFiles = files;
}

function requireLocalFiles(): LocalFiles {
  if (!localFiles) throw new Error(t('files.outsideNeedsDesktop'));
  return localFiles();
}

/**
 * `file://`-Adresse eines absoluten Pfads, auch unter Windows (`C:\Notizen` →
 * `file:///C:/Notizen`). Jeder Teil ist kodiert, damit `#`, `?` und Leerzeichen den Pfad nicht
 * abschneiden.
 */
export function fileUrlOf(absolutePath: string): string {
  const slashed = absolutePath.replace(/\\/g, '/');
  const rooted = slashed.startsWith('/') ? slashed : `/${slashed}`;
  const encoded = rooted
    .split('/')
    .map((part) => (/^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)))
    .join('/');
  return `file://${encoded}`;
}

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

export interface ResourceOptions {
  /** Anfang der Ressourcen-URLs des Vaults; ohne ihn gibt es kein `getResourcePath`. */
  readonly resourceBase?: string;
  /** Änderungszeit einer Datei, soweit das Vault-Modell sie kennt. */
  readonly modifiedAt?: (path: string) => number | undefined;
  /** Gleicht das Vault-Modell nach einer Änderung über den Adapter sofort ab. */
  readonly sync?: (changes: readonly VaultChange[]) => Promise<void>;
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
 * Er reicht alles an den {@link VaultAdapter} des Main-Prozesses weiter, am Vault-Modell vorbei.
 * Nach dem Schreiben gleicht er das Modell ab, statt auf den Watcher zu warten: Plugins schreiben
 * über den Adapter und suchen die Datei gleich danach im Vault (Find Unlinked Files). Endgültig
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
  readonly #resources: ResourceOptions;
  /**
   * Wann über diesen Adapter zuletzt geschrieben wurde. Von versteckten Dateien weiß das Modell
   * nichts; {@link getResourcePath} braucht ihre Zeit trotzdem.
   */
  readonly #written = new Map<string, number>();

  constructor(
    adapter: VaultAdapter,
    name: string,
    basePath: string,
    resources: ResourceOptions = {},
  ) {
    this.#adapter = adapter;
    this.#name = name;
    this.#basePath = basePath;
    this.#resources = resources;
  }

  getName(): string {
    return this.#name;
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): derselbe Pfad wie {@link getBasePath} als Eigenschaft. Im
   * Korpus aller Plugins lesen 294 `adapter.basePath`; fehlt er, scheitert `path.join` mit
   * `The "path" argument must be of type string`.
   */
  get basePath(): string {
    return this.#basePath;
  }

  /**
   * Inoffiziell (Stufe 3): die Node-Module, mit denen Plugins am Vault vorbei auf Dateien zugreifen
   * (Text Generator, Mind Map). `undefined` ohne Desktop-App. Mycel selbst nutzt sie nicht.
   */
  get fs(): unknown {
    return nodeModules?.('fs');
  }

  get fsPromises(): unknown {
    return (nodeModules?.('fs') as { promises?: unknown } | undefined)?.promises;
  }

  get path(): unknown {
    return nodeModules?.('path');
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

  /**
   * Die `file://`-Adresse eines Eintrags (11 Plugins im Korpus, etwa Notebook Navigator, QuickAdd,
   * Meta Bind). Zum Laden von Bildern taugt {@link getResourcePath} besser: Das eigene Protokoll
   * prüft, dass die Datei im Vault liegt.
   */
  getFilePath(normalizedPath: string): string {
    return fileUrlOf(this.getFullPath(normalizedPath));
  }

  /** Liest eine Datei irgendwo auf dem Rechner (absoluter Pfad). */
  static async readLocalFile(path: string): Promise<ArrayBuffer> {
    const data = await requireLocalFiles().readFile(path);
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  }

  /** Legt einen Ordner irgendwo auf dem Rechner an, samt fehlender Eltern (absoluter Pfad). */
  static async mkdir(path: string): Promise<void> {
    await requireLocalFiles().mkdir(path, { recursive: true });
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
    const path = normalizePath(normalizedPath);
    return this.#writing(path, this.#adapter.write(path, data));
  }

  writeBinary(
    normalizedPath: string,
    data: ArrayBuffer,
    _options?: DataWriteOptions,
  ): Promise<void> {
    const path = normalizePath(normalizedPath);
    return this.#writing(path, this.#adapter.writeBinary(path, data));
  }

  async append(normalizedPath: string, data: string, _options?: DataWriteOptions): Promise<void> {
    const path = normalizePath(normalizedPath);
    const current = (await this.exists(path)) ? await this.#adapter.read(path) : '';
    await this.write(path, current + data);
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
    await this.writeBinary(path, concat(current, data));
  }

  async process(
    normalizedPath: string,
    fn: (data: string) => string,
    _options?: DataWriteOptions,
  ): Promise<string> {
    const path = normalizePath(normalizedPath);
    const data = fn(await this.#adapter.read(path));
    await this.write(path, data);
    return data;
  }

  /**
   * URL im eigenen Protokoll des Main-Prozesses, mit `?<mtime>` gegen veraltete Caches. Synchron,
   * deshalb nur mit bekannten Zeiten: Eine versteckte Datei, die hier niemand geschrieben hat,
   * bekommt keine. Ob es die Datei gibt, prüft erst das Laden.
   */
  getResourcePath(normalizedPath: string): string {
    const { resourceBase, modifiedAt } = this.#resources;
    if (resourceBase === undefined) return notSupported('DataAdapter.getResourcePath');
    const path = normalizePath(normalizedPath);
    const known = Math.max(modifiedAt?.(path) ?? 0, this.#written.get(path) ?? 0);
    return resourceUrl(resourceBase, path, known || undefined);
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
      if (files.length + folders.length > 0) throw new Error(t('files.folderNotEmpty', { path }));
    }
    await this.remove(path);
  }

  remove(normalizedPath: string): Promise<void> {
    const path = normalizePath(normalizedPath);
    return this.#existing(path, this.#adapter.trash(path)).then(() =>
      this.#sync([{ type: 'delete', path }]),
    );
  }

  async rename(normalizedPath: string, normalizedNewPath: string): Promise<void> {
    const path = normalizePath(normalizedPath);
    const target = normalizePath(normalizedNewPath);
    await this.#existing(path, this.#adapter.rename(path, target));
    this.#written.set(target, Date.now());
    await this.#sync([
      { type: 'delete', path },
      { type: 'create', path: target },
    ]);
  }

  /** Kopiert eine Datei; scheitert, wenn es das Ziel schon gibt. */
  async copy(normalizedPath: string, normalizedNewPath: string): Promise<void> {
    const target = normalizePath(normalizedNewPath);
    if (await this.exists(target)) throw new Error(t('files.exists', { path: target }));
    const data = await this.readBinary(normalizedPath);
    await this.writeBinary(target, data);
  }

  async #writing(path: string, task: Promise<void>): Promise<void> {
    await task;
    this.#written.set(path, Date.now());
    await this.#sync([{ type: 'update', path }]);
  }

  /** Scheitert der Abgleich, ist trotzdem geschrieben; der Watcher holt ihn nach. */
  async #sync(changes: readonly VaultChange[]): Promise<void> {
    await this.#resources.sync?.(changes).catch((error: unknown) => console.error(error));
  }

  /** Reicht `task` weiter; scheitert er, weil `path` fehlt, mit `code: 'ENOENT'`. */
  async #existing<T>(path: string, task: Promise<T>): Promise<T> {
    try {
      return await task;
    } catch (error) {
      if ((await this.#adapter.stat(path)) !== null) throw error;
      throw Object.assign(new Error(`ENOENT: ${t('files.missing', { path })}`, { cause: error }), {
        code: 'ENOENT',
      });
    }
  }
}
