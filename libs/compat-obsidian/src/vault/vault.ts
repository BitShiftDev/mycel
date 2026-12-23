import { t } from '@mycel/i18n';
import {
  isHiddenPath,
  normalizePath,
  VaultFile,
  VaultFolder,
  type MergeResult,
  type Vault as VaultModel,
  type VaultEntry,
  type VaultEvent,
} from '@mycel/api-v2';
import { Events } from '../api/events';
import { FileSystemAdapter, type DataWriteOptions } from './data-adapter';
import { entryOf, TAbstractFile, TFile, TFolder, wrapEntry } from './files';

export interface VaultOptions {
  /** Konfigurationsordner im Vault; Standard `.obsidian` (Bauplan 7). */
  readonly configDir?: string;
  /** Quelle für `getConfig`; ohne sie gelten nur die Voreinstellungen. */
  readonly config?: { get(key: string): unknown };
  /** Absoluter Pfad des Vault-Ordners, für `FileSystemAdapter.getBasePath()`. */
  readonly basePath?: string;
  /** Anfang der Ressourcen-URLs, für `getResourcePath`. */
  readonly resourceBase?: string;
}

const DEFAULT_CONFIG_DIR = '.obsidian';

/**
 * Voreinstellungen für Schlüssel aus `app.json`, die Plugins im Korpus lesen (Bauplan 10,
 * Schritt 1), soweit Mycel sich schon so verhält: Wiki-Links, neue Dateien und Anhänge im Stamm,
 * lesbare Zeilenlänge, kein Vim-Modus.
 */
const APP_CONFIG_DEFAULTS: Readonly<Record<string, unknown>> = {
  useMarkdownLinks: false,
  newFileLocation: 'root',
  attachmentFolderPath: '/',
  readableLineLength: true,
  vimMode: false,
  // Mycel hat keine mobile Werkzeugleiste; Commander liest die Liste ungeprüft.
  mobileToolbarCommands: [],
};

/**
 * Rund 3000 Plugins suchen in der Meldung nach „already exists“, um einen vorhandenen Ordner
 * hinzunehmen; auf Deutsch hielten sie das für einen echten Fehler (SystemSculpt).
 */
const FILE_EXISTS = 'File already exists.';
const FOLDER_EXISTS = 'Folder already exists.';

function concat(a: ArrayBuffer, b: ArrayBuffer): ArrayBuffer {
  const result = new Uint8Array(a.byteLength + b.byteLength);
  result.set(new Uint8Array(a), 0);
  result.set(new Uint8Array(b), a.byteLength);
  return result.buffer;
}

/** Der normalisierte Pfad, wenn er versteckt ist, sonst `null`. */
function hiddenPath(path: string): string | null {
  const normalized = normalizePath(path);
  return normalized !== '/' && isHiddenPath(normalized) ? normalized : null;
}

/** Ordner eines Pfads; leer für den Stamm. */
function parentOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')));
}

/** Das Vault-Modell hinter einem Vault, außerhalb der Instanz: Plugins sollen es nicht sehen. */
const models = new WeakMap<Vault, VaultModel>();

/** Speichert, ohne fremde Änderungen zu überschreiben (`reconcile` am Vault-Modell). */
export async function reconcileFile(
  vault: Vault,
  file: TFile,
  merge: (disk: string | null) => MergeResult,
): Promise<void> {
  const model = models.get(vault);
  if (!model) throw new Error(t('pluginErrors.unknownVault'));
  await model.reconcile(fileEntry(file), merge);
}

/** Der Dateieintrag hinter einer Hülle; Plugins sind JavaScript, deshalb zur Laufzeit geprüft. */
function fileEntry(file: TFile): VaultFile {
  const entry = entryOf(file as TAbstractFile);
  if (!(entry instanceof VaultFile))
    throw new Error(t('pluginErrors.notAFile', { path: entry.path }));
  return entry;
}

/**
 * `app.vault` (Bauplan 6.2, Stufe 1): bildet das Vault-Modell aus `@mycel/core` auf die
 * Plugin-API ab. Dateien und Ordner kommen als {@link TFile} und {@link TFolder}, je Eintrag immer
 * dieselbe Hülle.
 *
 * Alle Schreibvorgänge laufen durch die Warteschlange des Modells; Ereignisse kommen aus dem Modell,
 * egal ob die Änderung von einem Plugin, der App oder der Festplatte stammt. Gelöscht wird nie
 * endgültig: `delete` verschiebt in den Papierkorb des Systems (Bauplan 6.4).
 */
export class Vault extends Events {
  /** Direkter Dateizugriff am Modell vorbei, auch auf versteckte Ordner wie `.obsidian/`. */
  readonly adapter: FileSystemAdapter;
  readonly configDir: string;
  readonly #model: VaultModel;
  readonly #config: VaultOptions['config'];
  /** Werte aus `setConfig`, nur für diese Sitzung; `app.json` bleibt unverändert. */
  readonly #overrides = new Map<string, unknown>();

  constructor(model: VaultModel, options: VaultOptions = {}) {
    super();
    this.#model = model;
    models.set(this, model);
    this.configDir = options.configDir ?? DEFAULT_CONFIG_DIR;
    this.#config = options.config;
    this.adapter = new FileSystemAdapter(model.adapter, model.name, options.basePath ?? '', {
      ...(options.resourceBase === undefined ? {} : { resourceBase: options.resourceBase }),
      modifiedAt: (path) => model.getFile(path)?.stat.mtime,
      sync: (changes) => model.applyChanges(changes),
    });
    model.on((event) => this.#forward(event));
  }

  /** Ruft `cb` für `root` und alles darunter auf, Eltern vor Kindern. */
  static recurseChildren(root: TFolder, cb: (file: TAbstractFile) => unknown): void {
    const pending: TAbstractFile[] = [root];
    for (let file = pending.pop(); file; file = pending.pop()) {
      cb(file);
      if (file instanceof TFolder) pending.push(...file.children.reverse());
    }
  }

  /**
   * Inoffiziell, aber verbreitet (Bauplan 6.2, Stufe 3): Wert aus `app.json` oder
   * `appearance.json`, etwa `theme`, `accentColor` oder `useMarkdownLinks`.
   */
  getConfig(key: string): unknown {
    if (this.#overrides.has(key)) return this.#overrides.get(key);
    return this.#config?.get(key) ?? APP_CONFIG_DEFAULTS[key];
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): setzt einen Wert, den {@link getConfig} danach liefert,
   * und meldet `config-changed`. Mycel schreibt `app.json` nicht (Bauplan 7); der Wert gilt bis
   * zum Schließen des Vaults. Plugins setzen ihn meist bei jedem Laden neu (Open Tab Settings,
   * Show Hidden Files); `undefined` nimmt ihn zurück.
   */
  setConfig(key: string, value: unknown): void {
    if (value === undefined) this.#overrides.delete(key);
    else this.#overrides.set(key, value);
    this.trigger('config-changed', key);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): dieselben Werte wie {@link getConfig} als Eigenschaften,
   * etwa `vault.config.cssTheme`. Lesen geht, Aufzählen und Schreiben nicht.
   */
  get config(): Readonly<Record<string, unknown>> {
    return new Proxy<Record<string, unknown>>(
      {},
      { get: (_target, key) => (typeof key === 'string' ? this.getConfig(key) : undefined) },
    );
  }

  /** Inoffiziell (Stufe 3): Eintrag ohne Rücksicht auf Groß- und Kleinschreibung. */
  getAbstractFileByPathInsensitive(path: string): TAbstractFile | null {
    const exact = this.getAbstractFileByPath(path);
    if (exact) return exact;
    const wanted = path.toLowerCase();
    const found = this.#model.allEntries().find((entry) => entry.path.toLowerCase() === wanted);
    return found ? this.#wrap(found) : null;
  }

  /**
   * Inoffiziell (Stufe 3): `base.extension`, oder mit Zähler (`base 1.extension`), wenn es den
   * Pfad schon gibt, auch nur in anderer Schreibweise.
   */
  getAvailablePath(base: string, extension: string): string {
    const suffix = extension ? `.${extension}` : '';
    const taken = new Set(this.#model.allEntries().map((entry) => entry.path.toLowerCase()));
    let path = `${base}${suffix}`;
    for (let n = 1; taken.has(path.toLowerCase()); n++) path = `${base} ${n}${suffix}`;
    return path;
  }

  /** Inoffiziell (Stufe 3): freier Pfad für einen Anhang; Anhänge liegen vorerst im Stamm. */
  getAvailablePathForAttachments(
    filename: string,
    extension: string,
    _currentFile?: TFile | null,
  ): Promise<string> {
    return Promise.resolve(this.getAvailablePath(filename, extension));
  }

  getName(): string {
    return this.#model.name;
  }

  // Views ohne Zustand fragen mit `undefined` nach ihrer Datei; das ist keine Datei, kein Fehler.
  getAbstractFileByPath(path: string): TAbstractFile | null {
    if (typeof path !== 'string') return null;
    const entry = this.#model.getEntry(path);
    return entry ? this.#wrap(entry) : null;
  }

  getFileByPath(path: string): TFile | null {
    if (typeof path !== 'string') return null;
    const file = this.#model.getFile(path);
    return file ? wrapEntry(file, this) : null;
  }

  getFolderByPath(path: string): TFolder | null {
    if (typeof path !== 'string') return null;
    const folder = this.#model.getFolder(path);
    return folder ? wrapEntry(folder, this) : null;
  }

  getRoot(): TFolder {
    return wrapEntry(this.#model.root, this);
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): wie {@link getRoot} (Flexplorer). */
  get root(): TFolder {
    return this.getRoot();
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): Dateien und Ordner nach Pfad, nur zum Lesen (Strange New
   * Worlds). Eine Sicht auf das Modell, damit der Zugriff auch in großen Vaults nichts kostet.
   */
  get fileMap(): Readonly<Record<string, TAbstractFile>> {
    const find = (key: string | symbol) =>
      typeof key === 'string' ? (this.getAbstractFileByPath(key) ?? undefined) : undefined;
    return new Proxy<Record<string, TAbstractFile>>(
      {},
      {
        get: (_target, key) => find(key),
        has: (_target, key) => find(key) !== undefined,
        ownKeys: () => this.getAllLoadedFiles().map((file) => file.path),
        getOwnPropertyDescriptor: (_target, key) => {
          const value = find(key);
          return value && { value, enumerable: true, configurable: true };
        },
      },
    );
  }

  /** Inoffiziell (Stufe 3): ob es den Pfad auf der Festplatte gibt, auch versteckt (Hot Reload). */
  exists(path: string, sensitive?: boolean): Promise<boolean> {
    return this.adapter.exists(path, sensitive);
  }

  /** Inoffiziell (Stufe 3): Pfad einer Datei im Konfigurationsordner, ohne `.json`. */
  getConfigFile(name: string): string {
    return `${this.configDir}/${name}.json`;
  }

  /**
   * Inoffiziell (Stufe 3): liest eine Datei im Konfigurationsordner; `null`, wenn sie fehlt
   * (On-Demand Plugins, Workspaces Plus).
   */
  async readConfigJson(name: string): Promise<unknown> {
    const path = this.getConfigFile(name);
    if (!(await this.adapter.exists(path))) return null;
    return JSON.parse(await this.adapter.read(path)) as unknown;
  }

  /** Alle Dateien und Ordner samt Stamm. */
  getAllLoadedFiles(): TAbstractFile[] {
    return [this.getRoot(), ...this.#model.allEntries().map((entry) => this.#wrap(entry))];
  }

  getAllFolders(includeRoot = false): TFolder[] {
    const folders = this.#model
      .allEntries()
      .filter((entry) => entry instanceof VaultFolder)
      .map((folder) => wrapEntry(folder, this));
    return includeRoot ? [this.getRoot(), ...folders] : folders;
  }

  getFiles(): TFile[] {
    return this.#model.files().map((file) => wrapEntry(file, this));
  }

  getMarkdownFiles(): TFile[] {
    return this.#model.markdownFiles().map((file) => wrapEntry(file, this));
  }

  async create(path: string, data: string, _options?: DataWriteOptions): Promise<TFile> {
    const hidden = hiddenPath(path);
    if (hidden) return this.#createHiddenFile(hidden, (to) => this.#model.adapter.write(to, data));
    this.#checkUnknown(path, FILE_EXISTS);
    return wrapEntry(await this.#createInModel(path, () => this.#model.create(path, data)), this);
  }

  async createBinary(path: string, data: ArrayBuffer, _options?: DataWriteOptions): Promise<TFile> {
    const hidden = hiddenPath(path);
    if (hidden) {
      return this.#createHiddenFile(hidden, (to) => this.#model.adapter.writeBinary(to, data));
    }
    this.#checkUnknown(path, FILE_EXISTS);
    const file = await this.#createInModel(path, () => this.#model.createBinary(path, data));
    return wrapEntry(file, this);
  }

  async createFolder(path: string): Promise<TFolder> {
    const hidden = hiddenPath(path);
    if (!hidden) {
      this.#checkUnknown(path, FOLDER_EXISTS);
      return wrapEntry(await this.#model.createFolder(path), this);
    }
    await this.#checkFree(hidden, FOLDER_EXISTS);
    await this.#model.adapter.mkdir(hidden);
    return wrapEntry(this.#detachedFolder(hidden), this);
  }

  async read(file: TFile): Promise<string> {
    return this.#model.read(fileEntry(file));
  }

  async cachedRead(file: TFile): Promise<string> {
    return this.#model.cachedRead(fileEntry(file));
  }

  async readBinary(file: TFile): Promise<ArrayBuffer> {
    return this.#model.readBinary(fileEntry(file));
  }

  getResourcePath(file: TFile): string {
    return this.adapter.getResourcePath(file.path);
  }

  async modify(file: TFile, data: string, _options?: DataWriteOptions): Promise<void> {
    return this.#model.modify(fileEntry(file), data);
  }

  async modifyBinary(file: TFile, data: ArrayBuffer, _options?: DataWriteOptions): Promise<void> {
    return this.#model.modifyBinary(fileEntry(file), data);
  }

  async append(file: TFile, data: string, _options?: DataWriteOptions): Promise<void> {
    return this.#model.append(fileEntry(file), data);
  }

  async appendBinary(file: TFile, data: ArrayBuffer, _options?: DataWriteOptions): Promise<void> {
    const entry = fileEntry(file);
    await this.#model.modifyBinary(entry, concat(await this.#model.readBinary(entry), data));
  }

  async process(
    file: TFile,
    fn: (data: string) => string,
    _options?: DataWriteOptions,
  ): Promise<string> {
    return this.#model.process(fileEntry(file), fn);
  }

  async rename(file: TAbstractFile, newPath: string): Promise<void> {
    return this.#model.rename(entryOf(file), newPath);
  }

  /** Verschiebt in den Papierkorb des Systems; endgültiges Löschen kennt Mycel nicht. */
  async delete(file: TAbstractFile, _force?: boolean): Promise<void> {
    return this.#model.trash(entryOf(file));
  }

  /** `system: false` verschiebt nach `.trash/` im Vault, sonst in den Papierkorb des Systems. */
  async trash(file: TAbstractFile, system: boolean): Promise<void> {
    const entry = entryOf(file);
    if (system) {
      await this.#model.trash(entry);
      return;
    }
    await this.adapter.trashLocal(entry.path);
    // Der Watcher meldet das später auch; so stimmt das Modell schon beim Zurückkehren.
    await this.#model.applyChanges([{ type: 'delete', path: entry.path }]);
  }

  /** Kopiert eine Datei oder einen Ordner samt Inhalt; scheitert, wenn es das Ziel schon gibt. */
  async copy<T extends TAbstractFile>(file: T, newPath: string): Promise<T> {
    const entry = entryOf(file);
    if (entry instanceof VaultFile) {
      const data = await this.#model.readBinary(entry);
      return wrapEntry(await this.#model.createBinary(newPath, data), this) as TAbstractFile as T;
    }
    const folder = await this.#model.createFolder(newPath);
    for (const child of [...entry.children]) {
      await this.copy(this.#wrap(child), `${folder.path}/${child.name}`);
    }
    return wrapEntry(folder, this) as TAbstractFile as T;
  }

  /** Liegt die Datei schon auf der Festplatte, kennt das Modell sie erst nach dem Versuch. */
  async #createInModel(path: string, create: () => Promise<VaultFile>): Promise<VaultFile> {
    try {
      return await create();
    } catch (error) {
      this.#checkUnknown(path, FILE_EXISTS);
      throw error;
    }
  }

  /*
   * Versteckte Pfade wie `.tasknotes/` gehören nicht ins Vault-Modell, Plugins legen dort aber
   * eigene Dateien an. Sie entstehen über den Adapter; zurück kommt ein loser Eintrag, den weder
   * `getFiles` noch `getAbstractFileByPath` kennen.
   */
  async #createHiddenFile(path: string, write: (path: string) => Promise<void>): Promise<TFile> {
    await this.#checkFree(path, FILE_EXISTS);
    await write(path);
    const stat = await this.#model.adapter.stat(path);
    const parent = this.#detachedFolder(parentOf(path));
    const file = new VaultFile(path, parent, {
      ctime: stat?.ctime ?? 0,
      mtime: stat?.mtime ?? 0,
      size: stat?.size ?? 0,
    });
    return wrapEntry(file, this);
  }

  async #checkFree(path: string, message: string): Promise<void> {
    if ((await this.#model.adapter.stat(path)) !== null) throw new Error(message);
  }

  #checkUnknown(path: string, message: string): void {
    if (this.#model.getEntry(path)) throw new Error(message);
  }

  #detachedFolder(path: string): VaultFolder {
    if (path === '') return this.#model.root;
    const known = this.#model.getEntry(path);
    if (known instanceof VaultFolder) return known;
    return new VaultFolder(path, this.#detachedFolder(parentOf(path)));
  }

  #wrap(entry: VaultEntry): TAbstractFile {
    return wrapEntry(entry, this);
  }

  #forward(event: VaultEvent): void {
    const file = this.#wrap(event.entry);
    if (event.type === 'rename') this.trigger('rename', file, event.oldPath);
    else this.trigger(event.type, file);
  }
}
