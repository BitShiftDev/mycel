import { Emitter, type Unsubscribe } from '../events/emitter';
import type { Vault, VaultEvent } from '../vault/vault';
import { VaultFile } from '../vault/vault-entry';
import type { CachedMetadata, FrontmatterLinkCache, ReferenceCache } from './cached-metadata';
import { getAllTags } from './frontmatter-values';
import { LinkResolver } from './link-resolver';
import { getLinkpath } from './link-text';

/**
 * Liest Metadaten aus dem Text einer Notiz. Asynchron, weil der Parser im Worker läuft
 * (Bauplan 5, P2); der Kern kennt den Parser nicht, er kommt von außen (Bauplan 4.1, Regel 2).
 */
export interface MetadataParser {
  parse(text: string): Promise<CachedMetadata>;
}

/** Ereignisse wie `MetadataCache.on(...)` in `obsidian.d.ts`. */
export type MetadataEvent =
  | {
      readonly type: 'changed';
      readonly file: VaultFile;
      readonly data: string;
      readonly cache: CachedMetadata;
    }
  | {
      readonly type: 'deleted';
      readonly file: VaultFile;
      readonly prevCache: CachedMetadata | null;
    }
  | { readonly type: 'resolve'; readonly file: VaultFile }
  | { readonly type: 'resolved' };

export interface MetadataCacheOptions {
  readonly parser: MetadataParser;
  /** Wie viele Notizen gleichzeitig gelesen und geparst werden. */
  readonly concurrency?: number;
  /** Fehler beim Lesen oder Parsen und aus Listenern; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
}

/** Linkziele je Quelle mit Anzahl, wie `resolvedLinks` und `unresolvedLinks` der Plugin-API. */
export type LinkCounts = Record<string, Record<string, number>>;

/** Ein Verweis im Text oder in der Frontmatter; nur Verweise im Text haben eine `position`. */
export type LinkReference = ReferenceCache | FrontmatterLinkCache;

/** Ein Ziel, auf das eine Notiz verweist, mit allen Verweisen darauf in Textreihenfolge. */
export interface OutgoingLink {
  /** Link-Pfad ohne Abschnitt, wie er beim ersten Verweis steht. */
  readonly linkpath: string;
  /** Aufgelöste Datei; `null`, wenn es sie (noch) nicht gibt. */
  readonly target: VaultFile | null;
  readonly references: readonly LinkReference[];
}

const DEFAULT_CONCURRENCY = 8;

/** Verweise im Text kommen nach ihrer Stelle, Frontmatter-Verweise zuerst. */
function compareReferences(a: LinkReference, b: LinkReference): number {
  const offsetA = 'position' in a ? a.position.start.offset : -1;
  const offsetB = 'position' in b ? b.position.start.offset : -1;
  return offsetA - offsetB;
}

function isNote(file: VaultFile): boolean {
  return file.extension.toLowerCase() === 'md';
}

function sameCounts(a: Record<string, number> | undefined, b: Record<string, number>): boolean {
  if (!a) return false;
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] === b[key]);
}

/**
 * Der Index über alle Notizen: Metadaten je Datei und die aufgelösten Links zwischen ihnen
 * (Bauplan 5, P2: „Wiki-Links, Embeds, Block-Referenzen“).
 *
 * Folgt dem Vault: Neue und geänderte Notizen werden gelesen und geparst, höchstens
 * {@link MetadataCacheOptions.concurrency} gleichzeitig. Kommt während des Parsens eine neuere
 * Änderung, gilt nur deren Ergebnis. Ändert sich die Dateimenge (anlegen, löschen, umbenennen,
 * auch bei Bildern), werden alle Links neu aufgelöst, sobald die Warteschlange leer ist; danach
 * folgt `resolved`. Der Index ist nur Cache und lässt sich jederzeit neu aufbauen (Bauplan 1,
 * Grundsatz 1).
 */
export class MetadataCache {
  readonly resolvedLinks: LinkCounts = {};
  readonly unresolvedLinks: LinkCounts = {};

  private readonly vault: Vault;
  private readonly parser: MetadataParser;
  private readonly concurrency: number;
  private readonly onError: (error: unknown) => void;
  private readonly events: Emitter<MetadataEvent>;
  private readonly resolver: LinkResolver;
  private readonly caches = new Map<string, CachedMetadata>();
  /** Zähler je Datei; ein Ergebnis gilt nur, wenn seither keine neuere Änderung kam. */
  private readonly versions = new Map<VaultFile, number>();
  /** Wartende Dateien in Einfügereihenfolge; ein `Set`, damit Doppelte entfallen. */
  private readonly waiting = new Set<VaultFile>();
  /** Neu indizierte Notizen, die bei der nächsten vollständigen Auflösung `resolve` melden. */
  private readonly freshlyIndexed = new Set<string>();
  private running = 0;
  /** Notizen, die gerade gelesen und geparst werden. */
  private readonly inFlight = new Map<VaultFile, Promise<void>>();
  private needsFullResolve = false;
  private pendingResolved = false;
  private settleScheduled = false;
  private idleWaiters: (() => void)[] = [];
  private readonly unsubscribe: Unsubscribe;
  private disposed = false;
  /** `initialize()` läuft oder lief schon. */
  private initializing = false;
  private complete = false;

  constructor(vault: Vault, options: MetadataCacheOptions) {
    this.vault = vault;
    this.parser = options.parser;
    this.concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
    this.onError = options.onError ?? ((error) => console.error('Fehler im Index:', error));
    this.events = new Emitter(this.onError);
    this.resolver = new LinkResolver(vault);
    this.unsubscribe = vault.on((event) => this.onVaultEvent(event));
  }

  on(listener: (event: MetadataEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Indiziert alle Notizen, die der Vault schon kennt; erfüllt sich nach dem ersten `resolved`. */
  initialize(): Promise<void> {
    this.initializing = true;
    for (const file of this.vault.markdownFiles()) this.enqueue(file);
    this.needsFullResolve = true;
    this.pendingResolved = true;
    this.scheduleSettle();
    return this.whenIdle();
  }

  /** Ob der erste vollständige Durchlauf fertig ist, also einmal `resolved` kam. */
  get initialized(): boolean {
    return this.complete;
  }

  /** Erfüllt sich, sobald nichts mehr zu lesen, zu parsen oder aufzulösen ist. */
  whenIdle(): Promise<void> {
    if (this.isIdle() && !this.settleScheduled) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /**
   * Zieht eine Notiz ohne Metadaten vor: Wer eine eben angelegte Datei öffnet, soll nicht hinter
   * der Warteschlange stehen. `null`, wenn es nichts abzuwarten gibt.
   */
  ensureIndexed(file: VaultFile): Promise<void> | null {
    if (this.disposed || this.caches.has(file.path)) return null;
    if (this.waiting.delete(file)) return this.start(file);
    return this.inFlight.get(file) ?? null;
  }

  getFileCache(file: VaultFile): CachedMetadata | null {
    return this.caches.get(file.path) ?? null;
  }

  getCache(path: string): CachedMetadata | null {
    return this.caches.get(path) ?? null;
  }

  /** Pfade aller Notizen, zu denen es schon Metadaten gibt. */
  cachedPaths(): string[] {
    return [...this.caches.keys()];
  }

  /** Beste Datei zu einem Link-Pfad ohne Abschnitt, gesehen von `sourcePath` aus. */
  getFirstLinkpathDest(linkpath: string, sourcePath: string): VaultFile | null {
    return this.resolver.resolve(linkpath, sourcePath);
  }

  /**
   * Link-Text für eine Datei: der Name, wenn er im Vault eindeutig ist, sonst der ganze Pfad.
   * Notizen ohne `.md`, solange `omitMdExtension` nicht `false` ist.
   */
  fileToLinktext(file: VaultFile, _sourcePath: string, omitMdExtension = true): string {
    const omit = omitMdExtension && isNote(file);
    const name = omit ? file.basename : file.name;
    if (this.resolver.sameNameCount(file) <= 1) return name;
    return omit ? file.path.slice(0, -file.extension.length - 1) : file.path;
  }

  /**
   * Alle Verweise anderer Notizen (und der Notiz selbst) auf `file`, je Quellpfad in
   * Textreihenfolge (Bauplan 5, P2: Backlinks). Quellen in der Reihenfolge des Index.
   */
  getBacklinksForFile(file: VaultFile): Map<string, LinkReference[]> {
    const result = new Map<string, LinkReference[]>();
    for (const [sourcePath, targets] of Object.entries(this.resolvedLinks)) {
      if (!targets[file.path]) continue;
      const cache = this.caches.get(sourcePath);
      if (!cache) continue;
      const references = this.referencesOf(cache).filter((reference) => {
        const linkpath = getLinkpath(reference.link);
        return linkpath !== '' && this.resolver.resolve(linkpath, sourcePath) === file;
      });
      if (references.length > 0) result.set(sourcePath, references.sort(compareReferences));
    }
    return result;
  }

  /**
   * Die Ziele, auf die eine Notiz verweist (Bauplan 5, P2: ausgehende Links), in der Reihenfolge
   * des ersten Verweises. Verweise auf dieselbe Datei sind zusammengefasst, solche ohne Ziel nach
   * Link-Pfad ohne Rücksicht auf Groß- und Kleinschreibung.
   */
  getOutgoingLinks(file: VaultFile): OutgoingLink[] {
    const cache = this.caches.get(file.path);
    if (!cache) return [];
    const groups = new Map<
      string,
      { linkpath: string; target: VaultFile | null; references: LinkReference[] }
    >();
    for (const reference of this.referencesOf(cache).sort(compareReferences)) {
      const linkpath = getLinkpath(reference.link);
      if (linkpath === '') continue;
      const target = this.resolver.resolve(linkpath, file.path);
      const key = target ? `file:${target.path}` : `missing:${linkpath.toLowerCase()}`;
      const group = groups.get(key);
      if (group) group.references.push(reference);
      else groups.set(key, { linkpath, target, references: [reference] });
    }
    return [...groups.values()];
  }

  /**
   * Alle Tags im Vault mit der Zahl ihrer Vorkommen, aus Text und Frontmatter, Schlüssel mit `#`
   * so, wie sie in den Notizen stehen (wie `getTags()` der Plugin-API, Bauplan 6.2, Stufe 3).
   */
  getTags(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const cache of this.caches.values()) {
      for (const tag of getAllTags(cache) ?? []) counts[tag] = (counts[tag] ?? 0) + 1;
    }
    return counts;
  }

  /** Meldet sich vom Vault ab; laufende Ergebnisse werden verworfen. */
  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.waiting.clear();
    this.releaseWaiters();
  }

  private onVaultEvent(event: VaultEvent): void {
    const entry = event.entry;
    if (!(entry instanceof VaultFile)) return;
    switch (event.type) {
      case 'create':
        this.resolver.invalidate();
        this.needsFullResolve = true;
        if (isNote(entry)) this.enqueue(entry);
        break;
      case 'modify':
        if (isNote(entry)) this.enqueue(entry);
        break;
      case 'delete':
        this.resolver.invalidate();
        this.needsFullResolve = true;
        this.forget(entry, entry.path);
        break;
      case 'rename':
        this.resolver.invalidate();
        this.needsFullResolve = true;
        this.move(entry, event.oldPath);
        break;
    }
    this.scheduleSettle();
  }

  private move(file: VaultFile, oldPath: string): void {
    const cache = this.caches.get(oldPath);
    if (!isNote(file)) {
      this.forget(file, oldPath);
      return;
    }
    if (!cache) {
      this.enqueue(file);
      return;
    }
    this.caches.delete(oldPath);
    this.caches.set(file.path, cache);
    if (this.freshlyIndexed.delete(oldPath)) this.freshlyIndexed.add(file.path);
    this.moveKey(this.resolvedLinks, oldPath, file.path);
    this.moveKey(this.unresolvedLinks, oldPath, file.path);
  }

  private moveKey(counts: LinkCounts, from: string, to: string): void {
    const value = counts[from];
    delete counts[from];
    if (value) counts[to] = value;
  }

  private forget(file: VaultFile, path: string): void {
    this.waiting.delete(file);
    this.versions.delete(file);
    const prevCache = this.caches.get(path) ?? null;
    const known = this.caches.delete(path);
    this.freshlyIndexed.delete(path);
    delete this.resolvedLinks[path];
    delete this.unresolvedLinks[path];
    if (known) this.events.emit({ type: 'deleted', file, prevCache });
  }

  private enqueue(file: VaultFile): void {
    this.versions.set(file, (this.versions.get(file) ?? 0) + 1);
    this.waiting.add(file);
    this.pump();
  }

  private pump(): void {
    while (!this.disposed && this.running < this.concurrency && this.waiting.size > 0) {
      const file = this.waiting.values().next().value as VaultFile;
      this.waiting.delete(file);
      void this.start(file);
    }
  }

  private start(file: VaultFile): Promise<void> {
    this.running++;
    const task: Promise<void> = this.index(file)
      .catch((error: unknown) => this.onError(error))
      .finally(() => {
        this.running--;
        if (this.inFlight.get(file) === task) this.inFlight.delete(file);
        this.pump();
        this.scheduleSettle();
      });
    this.inFlight.set(file, task);
    return task;
  }

  private async index(file: VaultFile): Promise<void> {
    const version = this.versions.get(file);
    const data = await this.vault.cachedRead(file);
    const cache = await this.parser.parse(data);
    // Veraltet, gelöscht oder umbenannt in etwas anderes als eine Notiz: Ergebnis verwerfen.
    if (this.disposed || this.versions.get(file) !== version) return;
    if (this.vault.getFile(file.path) !== file || !isNote(file)) return;

    this.caches.set(file.path, cache);
    this.events.emit({ type: 'changed', file, data, cache });
    // Steht ohnehin eine vollständige Auflösung an, deckt sie diese Datei mit ab.
    if (this.needsFullResolve) this.freshlyIndexed.add(file.path);
    else this.resolveSource(file, true);
    this.pendingResolved = true;
  }

  /**
   * Löst die Links einer Notiz neu auf. Meldet `resolve`, wenn sich etwas geändert hat oder die
   * Notiz gerade neu indiziert wurde (`always`): Plugins warten darauf, dass eine Datei fertig ist.
   */
  private resolveSource(file: VaultFile, always: boolean): void {
    const cache = this.caches.get(file.path);
    if (!cache) return;
    const resolved: Record<string, number> = {};
    const unresolved: Record<string, number> = {};
    for (const reference of this.referencesOf(cache)) {
      const linkpath = getLinkpath(reference.link);
      // `[[#Abschnitt]]` zeigt auf die eigene Notiz und zählt nicht als Link.
      if (linkpath === '') continue;
      const target = this.resolver.resolve(linkpath, file.path);
      if (target) resolved[target.path] = (resolved[target.path] ?? 0) + 1;
      else unresolved[linkpath] = (unresolved[linkpath] ?? 0) + 1;
    }
    const changed =
      !sameCounts(this.resolvedLinks[file.path], resolved) ||
      !sameCounts(this.unresolvedLinks[file.path], unresolved);
    if (changed) {
      this.resolvedLinks[file.path] = resolved;
      this.unresolvedLinks[file.path] = unresolved;
    }
    if (changed || always) this.events.emit({ type: 'resolve', file });
  }

  private referencesOf(cache: CachedMetadata): LinkReference[] {
    return [...(cache.links ?? []), ...(cache.embeds ?? []), ...(cache.frontmatterLinks ?? [])];
  }

  private isIdle(): boolean {
    return this.disposed || (this.running === 0 && this.waiting.size === 0);
  }

  /**
   * Prüft im nächsten Mikrotask, ob alles erledigt ist. Ein Ordner-Umbenennen meldet viele
   * Dateien hintereinander; so folgt darauf nur eine Auflösung statt einer je Datei.
   */
  private scheduleSettle(): void {
    if (this.settleScheduled) return;
    this.settleScheduled = true;
    queueMicrotask(() => {
      this.settleScheduled = false;
      this.settle();
    });
  }

  private settle(): void {
    if (!this.isIdle()) return;
    if (!this.disposed) {
      if (this.needsFullResolve) {
        this.needsFullResolve = false;
        this.pendingResolved = true;
        for (const path of [...this.caches.keys()]) {
          const file = this.vault.getFile(path);
          if (file) this.resolveSource(file, this.freshlyIndexed.has(path));
        }
        this.freshlyIndexed.clear();
      }
      if (this.pendingResolved) {
        this.pendingResolved = false;
        if (this.initializing) this.complete = true;
        this.events.emit({ type: 'resolved' });
      }
    }
    this.releaseWaiters();
  }

  private releaseWaiters(): void {
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const resolve of waiters) resolve();
  }
}
