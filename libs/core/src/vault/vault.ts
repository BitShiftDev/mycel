import { t } from '@mycel/i18n';
import { Emitter, type Unsubscribe } from '../events/emitter';
import { conflictPath } from '../merge/conflict-name';
import { normalizeLineEndings } from '../merge/line-diff';
import type { MergeResult } from '../merge/merge-text';
import { normalizePath } from './normalize-path';
import type { VaultAdapter, VaultEntryStat } from './vault-adapter';
import { VaultFile, VaultFolder, type VaultEntry, type VaultFileStat } from './vault-entry';
import type { VaultChange } from './vault-ipc';

/** Änderung am Vault-Modell, egal ob aus der App oder von der Festplatte. */
export type VaultEvent =
  | { readonly type: 'create'; readonly entry: VaultEntry }
  | { readonly type: 'modify'; readonly entry: VaultFile }
  | {
      readonly type: 'delete';
      readonly entry: VaultEntry;
      /**
       * Der Eintrag verschwand auf der Festplatte, durch ein anderes Programm oder den Sync. Wer
       * noch Ungespeichertes dazu hat, darf ihn mit {@link Vault.reconcile} wieder anlegen.
       */
      readonly isExternal?: boolean;
    }
  | { readonly type: 'rename'; readonly entry: VaultEntry; readonly oldPath: string };

/** Zwei Fassungen einer Datei, die sich nicht ganz zusammenführen ließen. */
export interface VaultConflict {
  /** Die Datei mit der eigenen Fassung. */
  readonly file: VaultFile;
  /** Die andere Fassung, vollständig, als eigene Datei daneben. */
  readonly copy: VaultFile;
}

export interface VaultOptions {
  /** Angezeigter Name, üblicherweise der Ordnername. */
  readonly name?: string;
  /** Name dieses Rechners, für die Namen von Konfliktkopien. */
  readonly device?: string;
  /** Fehler aus Listenern; Standard ist `console.error`. */
  readonly onListenerError?: (error: unknown) => void;
}

/**
 * Versteckt sind Einträge, deren Pfad einen Bestandteil mit Punkt am Anfang hat: `.obsidian/`,
 * `.mycel/`, `.git/`, `.trash/`. Sie gehören nicht zu den Notizen und erscheinen weder im Modell
 * noch im Dateibaum; Konfiguration liest man direkt über den Adapter (Bauplan 7).
 */
export function isHiddenPath(path: string): boolean {
  return path.split('/').some((part) => part.startsWith('.'));
}

/** So viele Dateien fragt das Einlesen gleichzeitig ab. */
const STAT_BATCH = 64;

function parentPathOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '/' : path.slice(0, index);
}

function toFileStat(stat: VaultEntryStat): VaultFileStat {
  return { ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
}

function sameStat(a: VaultFileStat, b: VaultFileStat): boolean {
  return a.mtime === b.mtime && a.size === b.size;
}

/**
 * Das Vault-Modell: Baum aus Dateien und Ordnern über einem {@link VaultAdapter}.
 *
 * Dateien sind die Wahrheit (Bauplan 1, Grundsatz 1): Das Modell ist nur ein Abbild und folgt
 * Änderungen auf der Festplatte über {@link applyChanges}. Alle Schreibvorgänge und alle
 * Änderungen vom Watcher laufen nacheinander durch eine Warteschlange. So meldet der Watcher eine
 * Datei, die die App gerade selbst geschrieben hat, nicht noch einmal als neu oder geändert:
 * Stimmen Änderungszeit und Größe, ist nichts passiert.
 */
export class Vault {
  readonly adapter: VaultAdapter;
  readonly name: string;
  readonly root = new VaultFolder('/', null);
  private readonly entries = new Map<string, VaultEntry>([['/', this.root]]);
  private readonly contentCache = new Map<VaultFile, string>();
  private readonly events: Emitter<VaultEvent>;
  private readonly conflicts: Emitter<VaultConflict>;
  private readonly restored: Emitter<VaultFile>;
  /** Auf der Festplatte gelöschte Dateien, siehe {@link reconcile}. */
  private readonly lost = new WeakSet<VaultEntry>();
  private readonly device: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(adapter: VaultAdapter, options: VaultOptions = {}) {
    this.adapter = adapter;
    this.name = options.name ?? '';
    this.device = options.device ?? '';
    this.events = new Emitter(options.onListenerError);
    this.conflicts = new Emitter(options.onListenerError);
    this.restored = new Emitter(options.onListenerError);
  }

  on(listener: (event: VaultEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Meldet jede Konfliktkopie, die beim Speichern oder Abgleichen entsteht. */
  onConflict(listener: (conflict: VaultConflict) => void): Unsubscribe {
    return this.conflicts.on(listener);
  }

  /** Meldet jede Datei, die außerhalb gelöscht wurde und durch ein Speichern wieder da ist. */
  onRestore(listener: (file: VaultFile) => void): Unsubscribe {
    return this.restored.on(listener);
  }

  /**
   * Liest den ganzen Baum vom Adapter. Meldet jeden gefundenen Eintrag als `create`, wie es die
   * Plugin-API für den ersten Ladevorgang beschreibt (`Vault.on('create')` in `obsidian.d.ts`).
   */
  load(): Promise<void> {
    return this.enqueue(() => this.loadFolder(this.root));
  }

  getEntry(path: string): VaultEntry | null {
    return this.entries.get(normalizePath(path)) ?? null;
  }

  getFile(path: string): VaultFile | null {
    const entry = this.getEntry(path);
    return entry instanceof VaultFile ? entry : null;
  }

  getFolder(path: string): VaultFolder | null {
    const entry = this.getEntry(path);
    return entry instanceof VaultFolder ? entry : null;
  }

  /** Alle Einträge außer dem Stamm. */
  allEntries(): VaultEntry[] {
    return [...this.entries.values()].filter((entry) => entry !== this.root);
  }

  files(): VaultFile[] {
    return [...this.entries.values()].filter((entry) => entry instanceof VaultFile);
  }

  markdownFiles(): VaultFile[] {
    return this.files().filter((file) => file.extension === 'md');
  }

  /** Liest direkt vom Adapter; für Inhalte, die danach geändert werden sollen. */
  async read(file: VaultFile): Promise<string> {
    const data = await this.adapter.read(file.path);
    this.contentCache.set(file, data);
    return data;
  }

  /** Liest aus dem Zwischenspeicher, falls die Datei seit dem letzten Lesen unverändert ist. */
  async cachedRead(file: VaultFile): Promise<string> {
    return this.contentCache.get(file) ?? this.read(file);
  }

  readBinary(file: VaultFile): Promise<ArrayBuffer> {
    return this.adapter.readBinary(file.path);
  }

  /** Legt eine Textdatei an; fehlende Ordner entstehen mit. Wirft, wenn es den Pfad schon gibt. */
  create(path: string, data: string): Promise<VaultFile> {
    return this.enqueue(async () => {
      const target = this.checkNewPath(path);
      await this.checkFreeOnDisk(target);
      await this.adapter.write(target, data);
      const file = await this.syncFile(target);
      this.contentCache.set(file, data);
      return file;
    });
  }

  createBinary(path: string, data: ArrayBuffer): Promise<VaultFile> {
    return this.enqueue(async () => {
      const target = this.checkNewPath(path);
      await this.checkFreeOnDisk(target);
      await this.adapter.writeBinary(target, data);
      return this.syncFile(target);
    });
  }

  createFolder(path: string): Promise<VaultFolder> {
    return this.enqueue(async () => {
      const target = this.checkNewPath(path);
      await this.adapter.mkdir(target);
      return this.ensureFolder(target);
    });
  }

  modify(file: VaultFile, data: string): Promise<void> {
    return this.enqueue(async () => {
      this.checkKnown(file);
      await this.adapter.write(file.path, data);
      await this.refreshFile(file, true);
      this.contentCache.set(file, data);
    });
  }

  modifyBinary(file: VaultFile, data: ArrayBuffer): Promise<void> {
    return this.enqueue(async () => {
      this.checkKnown(file);
      await this.adapter.writeBinary(file.path, data);
      this.contentCache.delete(file);
      await this.refreshFile(file, true);
    });
  }

  /** Liest, verändert und schreibt in einem Schritt der Warteschlange; liefert den neuen Text. */
  process(file: VaultFile, fn: (data: string) => string): Promise<string> {
    return this.enqueue(async () => {
      this.checkKnown(file);
      const data = fn(await this.adapter.read(file.path));
      await this.adapter.write(file.path, data);
      await this.refreshFile(file, true);
      this.contentCache.set(file, data);
      return data;
    });
  }

  /**
   * Speichert, ohne Änderungen anderer Programme zu überschreiben: `merge` bekommt den Text, der
   * jetzt auf der Festplatte steht (`null`, wenn die Datei fehlt), und liefert den neuen. Meldungen
   * des Watchers kommen verzögert, deshalb zählt nur dieser Blick auf die Datei selbst.
   *
   * Bei einem Konflikt entsteht zuerst die Kopie der anderen Fassung und erst danach wird
   * geschrieben. Scheitert die Kopie, bleibt die Datei, wie sie ist. Zeilenenden zählen nicht als
   * Änderung, und die Datei behält ihre.
   *
   * Eine Datei, die außerhalb gelöscht wurde, entsteht dabei neu: Wer sie noch bearbeitet, soll
   * seinen Text nicht verlieren. Was in Mycel selbst gelöscht wurde, bleibt gelöscht.
   */
  async reconcile(file: VaultFile, merge: (disk: string | null) => MergeResult): Promise<string> {
    const { text, copy, isRestored } = await this.enqueue(async () => {
      const isRestored = this.lost.has(file);
      if (!isRestored) this.checkKnown(file);
      const disk = await this.readIfPresent(file.path);
      const { text, conflict } = merge(disk);
      const copy = conflict && disk !== null ? await this.writeConflictCopy(file, disk) : null;
      const isWritten = disk === null || normalizeLineEndings(disk) !== normalizeLineEndings(text);
      const data = disk?.includes('\r') ? await withLineEndings(text, disk) : text;
      if (isWritten) await this.adapter.write(file.path, data);
      if (isRestored) this.reattach(file);
      await this.refreshFile(file, isWritten);
      this.contentCache.set(file, isWritten ? data : disk);
      return { text, copy, isRestored };
    });
    if (isRestored) this.restored.emit(file);
    if (copy) this.conflicts.emit({ file, copy });
    return text;
  }

  append(file: VaultFile, data: string): Promise<void> {
    return this.process(file, (current) => current + data).then(() => undefined);
  }

  /**
   * Benennt um oder verschiebt. Bei Ordnern meldet der Vault `rename` für den Ordner und für jeden
   * enthaltenen Eintrag mit dessen altem Pfad, damit Indizes jeden Pfad nachziehen können.
   */
  rename(entry: VaultEntry, newPath: string): Promise<void> {
    return this.enqueue(async () => {
      this.checkKnown(entry);
      if (entry === this.root) throw new Error(t('files.rootNotRenamable'));
      const target = this.checkNewPath(newPath);
      if (entry instanceof VaultFolder && target.startsWith(`${entry.path}/`)) {
        throw new Error(t('files.intoItself', { path: entry.path }));
      }
      await this.adapter.rename(entry.path, target);
      this.moveEntry(entry, target);
    });
  }

  /** Verschiebt in den Papierkorb des Systems; endgültiges Löschen gibt es nicht. */
  trash(entry: VaultEntry): Promise<void> {
    return this.enqueue(async () => {
      this.checkKnown(entry);
      if (entry === this.root) throw new Error(t('files.rootNotDeletable'));
      await this.adapter.trash(entry.path);
      this.removeEntry(entry);
    });
  }

  /**
   * Übernimmt Änderungen von der Festplatte (Watcher). Jede Änderung wird gegen den Adapter
   * geprüft, statt ihr blind zu glauben: Die Meldungen kommen gebündelt und mit Verzögerung, die
   * Datei kann inzwischen schon wieder anders aussehen.
   */
  applyChanges(changes: readonly VaultChange[]): Promise<void> {
    return this.enqueue(() => this.follow(changes));
  }

  /**
   * Lässt `change` den Vault-Ordner am Modell vorbei ändern, etwa beim Sync. Bis es fertig ist,
   * wartet jedes Speichern über den Vault; danach folgt das Modell den gemeldeten Änderungen.
   */
  changeOutside(change: () => Promise<readonly VaultChange[]>): Promise<void> {
    return this.enqueue(async () => this.follow(await change()));
  }

  private async follow(changes: readonly VaultChange[]): Promise<void> {
    for (const change of changes) {
      const path = normalizePath(change.path);
      if (path === '/' || isHiddenPath(path)) continue;
      await this.syncPath(path, change.type);
    }
  }

  /** Nimmt eine verlorene Datei wieder auf, als dasselbe Objekt, das ihre View noch hält. */
  private reattach(file: VaultFile): void {
    const other = this.entries.get(file.path);
    if (other) this.removeEntry(other);
    const parent = this.ensureFolder(parentPathOf(file.path));
    file.relocate(file.path, parent);
    this.lost.delete(file);
    this.attach(file, parent);
  }

  private async readIfPresent(path: string): Promise<string | null> {
    try {
      return await this.adapter.read(path);
    } catch (error) {
      if (await this.adapter.stat(path)) throw error;
      return null;
    }
  }

  /** Legt die andere Fassung neben der Datei ab; dieselbe Fassung nicht ein zweites Mal. */
  private async writeConflictCopy(file: VaultFile, data: string): Promise<VaultFile> {
    const now = new Date();
    for (let attempt = 1; ; attempt++) {
      const path = conflictPath(file.path, this.device, now, attempt);
      const stat = await this.adapter.stat(path);
      if (stat && (stat.type !== 'file' || (await this.adapter.read(path)) !== data)) continue;
      if (!stat) await this.adapter.write(path, data);
      const copy = await this.syncFile(path);
      this.contentCache.set(copy, data);
      return copy;
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /**
   * Was sich nicht lesen lässt, etwa ohne Leserecht, darf den übrigen Vault nicht versperren: Ein
   * solcher Ordner erscheint leer, eine solche Datei gar nicht.
   */
  private async loadFolder(folder: VaultFolder): Promise<void> {
    const listing = await this.adapter.list(folder.path).catch((error: unknown) => {
      if (folder === this.root) throw error;
      console.warn(`Ordner „${folder.path}“ lässt sich nicht lesen:`, error);
      return { files: [], folders: [] };
    });
    const { files, folders } = listing;
    for (const path of folders) {
      if (isHiddenPath(path) || this.entries.has(path)) continue;
      await this.loadFolder(this.addFolder(path, folder));
    }
    const fresh = files.filter((path) => !isHiddenPath(path) && !this.entries.has(path));
    // Jede Abfrage geht zum Main-Prozess und zurück; einzeln abgewartet summiert sich das.
    for (let start = 0; start < fresh.length; start += STAT_BATCH) {
      const batch = fresh.slice(start, start + STAT_BATCH);
      const stats = await Promise.all(batch.map((path) => this.statIfReadable(path)));
      batch.forEach((path, index) => {
        const stat = stats[index];
        if (stat?.type === 'file') this.addFile(path, folder, toFileStat(stat));
      });
    }
  }

  private async statIfReadable(path: string): Promise<VaultEntryStat | null> {
    try {
      return await this.adapter.stat(path);
    } catch (error) {
      console.warn(`Datei „${path}“ lässt sich nicht lesen:`, error);
      return null;
    }
  }

  /** Gleicht einen Pfad mit dem Adapter ab und meldet, was sich geändert hat. */
  private async syncPath(path: string, type?: VaultChange['type']): Promise<void> {
    let stat = await this.adapter.stat(path);
    const existing = this.entries.get(path);

    // Auf Windows und macOS findet `stat` einen Eintrag auch unter anderer Schreibweise. Meldet der
    // Watcher nach einem Umbenennen nur der Schreibweise „weg: notiz.md“, wäre der Pfad sonst noch
    // da und es entstünde neben `Notiz.md` ein zweiter Eintrag (Bauplan 9.1, Punkt 6).
    if (stat && type === 'delete' && !(await this.isListed(path))) stat = null;

    if (!stat) {
      if (existing) this.removeEntry(existing, true);
      return;
    }
    if (existing && (stat.type === 'file') !== existing instanceof VaultFile) {
      this.removeEntry(existing);
    } else if (existing instanceof VaultFile) {
      this.updateStat(existing, toFileStat(stat), false);
      return;
    } else if (existing) {
      return;
    }

    if (stat.type === 'file') {
      this.addFile(path, this.ensureFolder(parentPathOf(path)), toFileStat(stat));
    } else {
      // Ein von außen hineinkopierter Ordner kommt oft als eine einzige Meldung.
      await this.loadFolder(this.ensureFolder(path));
    }
  }

  /** Ob die Ordnerliste des Adapters den Pfad genau so (mit dieser Schreibweise) kennt. */
  private async isListed(path: string): Promise<boolean> {
    try {
      const listing = await this.adapter.list(parentPathOf(path));
      return listing.files.includes(path) || listing.folders.includes(path);
    } catch {
      // Ohne Auskunft gilt, was `stat` gesagt hat.
      return true;
    }
  }

  private async syncFile(path: string): Promise<VaultFile> {
    await this.syncPath(path);
    const file = this.entries.get(path);
    if (!(file instanceof VaultFile)) throw new Error(t('files.missingAfterWrite', { path }));
    return file;
  }

  /** Liest die Metadaten neu; `force` meldet `modify` auch bei gleicher Zeit und Größe. */
  private async refreshFile(file: VaultFile, force: boolean): Promise<void> {
    const stat = await this.adapter.stat(file.path);
    if (stat?.type !== 'file') {
      this.removeEntry(file, true);
      return;
    }
    this.updateStat(file, toFileStat(stat), force);
  }

  private updateStat(file: VaultFile, stat: VaultFileStat, force: boolean): void {
    if (!force && sameStat(file.stat, stat)) return;
    file.stat = stat;
    this.contentCache.delete(file);
    this.events.emit({ type: 'modify', entry: file });
  }

  private ensureFolder(path: string): VaultFolder {
    const existing = this.entries.get(path);
    if (existing instanceof VaultFolder) return existing;
    if (existing) throw new Error(t('files.isFileNotFolder', { path }));
    return this.addFolder(path, this.ensureFolder(parentPathOf(path)));
  }

  private addFolder(path: string, parent: VaultFolder): VaultFolder {
    const folder = new VaultFolder(path, parent);
    this.attach(folder, parent);
    return folder;
  }

  private addFile(path: string, parent: VaultFolder, stat: VaultFileStat): VaultFile {
    const file = new VaultFile(path, parent, stat);
    this.attach(file, parent);
    return file;
  }

  private attach(entry: VaultEntry, parent: VaultFolder): void {
    parent.children.push(entry);
    this.entries.set(entry.path, entry);
    this.events.emit({ type: 'create', entry });
  }

  private removeEntry(entry: VaultEntry, isExternal = false): void {
    if (entry instanceof VaultFolder) {
      for (const child of [...entry.children]) this.removeEntry(child, isExternal);
    }
    this.detach(entry);
    this.entries.delete(entry.path);
    if (entry instanceof VaultFile) this.contentCache.delete(entry);
    if (isExternal) this.lost.add(entry);
    this.events.emit({ type: 'delete', entry, ...(isExternal ? { isExternal } : {}) });
  }

  private moveEntry(entry: VaultEntry, target: string): void {
    const moved = [entry, ...(entry instanceof VaultFolder ? descendantsOf(entry) : [])];
    const oldPaths = new Map(moved.map((item) => [item, item.path]));
    const source = entry.path;
    const parent = this.ensureFolder(parentPathOf(target));

    this.detach(entry);
    for (const item of moved) this.entries.delete(item.path);
    entry.relocate(target, parent);
    parent.children.push(entry);
    for (const item of moved) {
      if (item !== entry) item.relocate(target + item.path.slice(source.length), item.parent);
      this.entries.set(item.path, item);
    }
    for (const item of moved) {
      this.events.emit({ type: 'rename', entry: item, oldPath: oldPaths.get(item) ?? '' });
    }
  }

  private detach(entry: VaultEntry): void {
    const siblings = entry.parent?.children;
    const index = siblings?.indexOf(entry) ?? -1;
    if (siblings && index >= 0) siblings.splice(index, 1);
  }

  private checkNewPath(path: string): string {
    const target = normalizePath(path);
    if (target === '/') throw new Error(t('files.pathMissing'));
    if (isHiddenPath(target)) {
      throw new Error(t('files.hiddenPath', { path: target }));
    }
    if (this.entries.has(target)) throw new Error(t('files.exists', { path: target }));
    return target;
  }

  /**
   * Ein anderes Programm kann die Datei eben erst angelegt haben, und unter Windows und macOS gibt es
   * sie auch in anderer Groß- und Kleinschreibung. Schreiben würde sie leeren.
   */
  private async checkFreeOnDisk(path: string): Promise<void> {
    if (!(await this.adapter.stat(path))) return;
    if (await this.isListed(path)) await this.syncPath(path);
    throw new Error(t('files.exists', { path }));
  }

  private checkKnown(entry: VaultEntry): void {
    if (this.entries.get(entry.path) !== entry) {
      throw new Error(t('files.notInVault', { path: entry.path }));
    }
  }
}

/** Alle Einträge unterhalb eines Ordners, Eltern vor Kindern. */
function descendantsOf(folder: VaultFolder): VaultEntry[] {
  return folder.children.flatMap((child) =>
    child instanceof VaultFolder ? [child, ...descendantsOf(child)] : [child],
  );
}

/** Erst bei Bedarf geladen: Die meisten Dateien haben nur `\n`. */
async function withLineEndings(text: string, original: string): Promise<string> {
  const { restoreLineEndings } = await import('../merge/restore-line-endings');
  return restoreLineEndings(text, original);
}
