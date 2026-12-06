import { DEFAULT_CONFIG_DIR, DEFAULT_OWN_CONFIG_DIR } from '../config/vault-config';
import { Emitter, type Unsubscribe } from '../events/emitter';
import { normalizePath } from '../vault/normalize-path';
import type { Vault } from '../vault/vault';
import type { VaultAdapter } from '../vault/vault-adapter';

/**
 * Ein Lesezeichen im Format von `bookmarks.json`. Die Einträge sind bewusst einfache, veränderbare
 * Objekte: Plugins lesen `items` und `getBookmarks()` direkt und geben dieselben Objekte an
 * `removeItem` zurück. Unbekannte Felder und Typen (etwa `graph`) bleiben beim Speichern erhalten.
 */
export interface BookmarkItemBase {
  type: string;
  /** Eigener Titel; ohne ihn zeigt die Liste Dateiname, Überschrift oder Suchbegriff. */
  title?: string;
  /** Anlagezeitpunkt in Millisekunden. */
  ctime: number;
  [key: string]: unknown;
}

/** Notiz oder Datei, mit `subpath` auch eine Überschrift (`#Titel`) oder ein Block (`#^id`). */
export interface FileBookmark extends BookmarkItemBase {
  type: 'file';
  path: string;
  subpath?: string;
}

export interface FolderBookmark extends BookmarkItemBase {
  type: 'folder';
  path: string;
}

export interface SearchBookmark extends BookmarkItemBase {
  type: 'search';
  query: string;
}

export interface UrlBookmark extends BookmarkItemBase {
  type: 'url';
  url: string;
}

export interface GroupBookmark extends BookmarkItemBase {
  type: 'group';
  title: string;
  items: BookmarkItem[];
}

export type BookmarkItem =
  FileBookmark | FolderBookmark | SearchBookmark | UrlBookmark | GroupBookmark | BookmarkItemBase;

/** Neues Lesezeichen ohne Anlagezeitpunkt; den setzt {@link Bookmarks.add}. */
export type NewBookmark =
  | Omit<FileBookmark, 'ctime'>
  | Omit<FolderBookmark, 'ctime'>
  | Omit<SearchBookmark, 'ctime'>
  | Omit<UrlBookmark, 'ctime'>
  | Omit<GroupBookmark, 'ctime'>;

/** Wo ein Eintrag stand; mit {@link Bookmarks.add} lässt er sich genau dorthin zurücklegen. */
export interface BookmarkPlace {
  readonly group: GroupBookmark | null;
  readonly index: number;
}

export type BookmarksEvent = { readonly type: 'changed' };

export interface BookmarksOptions {
  /** Ordner der Obsidian-Konfiguration; Standard `.obsidian`. */
  readonly configDir?: string;
  /** Eigener Ordner, in den Mycel schreibt; Standard `.mycel`. */
  readonly ownDir?: string;
  /** Vault-Modell, damit Lesezeichen Umbenennungen folgen. */
  readonly vault?: Vault;
  readonly now?: () => number;
  /** Fehler beim Speichern; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
}

export const BOOKMARKS_FILE = 'bookmarks.json';

export function isGroupBookmark(item: BookmarkItem): item is GroupBookmark {
  return item.type === 'group' && Array.isArray(item['items']);
}

export function isFileBookmark(item: BookmarkItem): item is FileBookmark {
  return item.type === 'file' && typeof item['path'] === 'string';
}

export function isFolderBookmark(item: BookmarkItem): item is FolderBookmark {
  return item.type === 'folder' && typeof item['path'] === 'string';
}

export function isSearchBookmark(item: BookmarkItem): item is SearchBookmark {
  return item.type === 'search' && typeof item['query'] === 'string';
}

export function isUrlBookmark(item: BookmarkItem): item is UrlBookmark {
  return item.type === 'url' && typeof item['url'] === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseItem(value: unknown): BookmarkItem | null {
  const type = isRecord(value) ? value['type'] : undefined;
  if (!isRecord(value) || typeof type !== 'string') return null;
  const ctime = value['ctime'];
  const item: BookmarkItemBase = { ...value, type, ctime: typeof ctime === 'number' ? ctime : 0 };
  if (item.type === 'group') {
    const group: GroupBookmark = {
      ...item,
      type: 'group',
      title: typeof item['title'] === 'string' ? item['title'] : '',
      items: parseItems(item['items']),
    };
    return group;
  }
  // Einträge ohne ihr Pflichtfeld wären nicht zu öffnen; sie fallen weg.
  if ((item.type === 'file' || item.type === 'folder') && typeof item['path'] !== 'string') {
    return null;
  }
  if (item.type === 'search' && typeof item['query'] !== 'string') return null;
  if (item.type === 'url' && typeof item['url'] !== 'string') return null;
  return item;
}

function parseItems(value: unknown): BookmarkItem[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseItem).filter((item): item is BookmarkItem => item !== null);
}

/** Liest den Inhalt von `bookmarks.json`; Unbrauchbares fällt still weg. */
export function parseBookmarks(json: unknown): BookmarkItem[] {
  return isRecord(json) ? parseItems(json['items']) : [];
}

/** Alle Lesezeichen außer Gruppen, in Anzeigereihenfolge (`getBookmarks()` der Plugin-API). */
export function flattenBookmarks(items: readonly BookmarkItem[]): BookmarkItem[] {
  return items.flatMap((item) => (isGroupBookmark(item) ? flattenBookmarks(item.items) : [item]));
}

/** Pfad nach einer Umbenennung von `from` nach `to`; `null`, wenn er nicht betroffen ist. */
function renamedPath(path: string, from: string, to: string): string | null {
  if (path === from) return to;
  if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
  return null;
}

/**
 * Lesezeichen des Vaults (Bauplan 5, P4: bookmarks): Notizen, Überschriften, Blöcke, Ordner,
 * Suchen und Adressen, in Gruppen beliebig tief.
 *
 * Gelesen wird `.mycel/bookmarks.json`, ohne sie `.obsidian/bookmarks.json`; geschrieben wird nur
 * die eigene Datei, damit Obsidian im selben Vault seine Lesezeichen behält (Bauplan 11,
 * paralleler Einsatz). Beim ersten Ändern übernimmt die eigene Datei also alle Lesezeichen aus
 * Obsidian. Umbenennungen im Vault ziehen Pfade nach; Lesezeichen gelöschter Dateien bleiben
 * stehen, damit ein versehentliches Löschen sie nicht mitnimmt.
 */
export class Bookmarks {
  readonly configDir: string;
  readonly ownDir: string;
  private root: BookmarkItem[] = [];
  private readonly events = new Emitter<BookmarksEvent>();
  private readonly now: () => number;
  private readonly onError: (error: unknown) => void;
  private readonly unsubscribeVault: Unsubscribe | null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly adapter: VaultAdapter,
    options: BookmarksOptions = {},
  ) {
    this.configDir = normalizePath(options.configDir ?? DEFAULT_CONFIG_DIR);
    this.ownDir = normalizePath(options.ownDir ?? DEFAULT_OWN_CONFIG_DIR);
    this.now = options.now ?? Date.now;
    this.onError =
      options.onError ??
      ((error) => console.error('Lesezeichen ließen sich nicht speichern:', error));
    this.unsubscribeVault =
      options.vault?.on((event) => {
        if (event.type === 'rename') this.followRename(event.oldPath, event.entry.path);
      }) ?? null;
  }

  /** Pfad der Datei, in die Mycel schreibt. */
  get ownPath(): string {
    return `${this.ownDir}/${BOOKMARKS_FILE}`;
  }

  /** Oberste Ebene, in Anzeigereihenfolge. Das Array selbst bitte nicht ändern. */
  get items(): BookmarkItem[] {
    return this.root;
  }

  /** Liest die Lesezeichen; fehlende oder kaputte Dateien zählen als leer. */
  async load(): Promise<void> {
    for (const path of [this.ownPath, `${this.configDir}/${BOOKMARKS_FILE}`]) {
      try {
        if ((await this.adapter.stat(path))?.type !== 'file') continue;
        this.root = parseBookmarks(JSON.parse(await this.adapter.read(path)));
        this.emit();
        return;
      } catch (error) {
        console.warn(`${path} wird ignoriert:`, error instanceof Error ? error.message : error);
      }
    }
  }

  on(listener: (event: BookmarksEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Alle Lesezeichen außer Gruppen. */
  getBookmarks(): BookmarkItem[] {
    return flattenBookmarks(this.root);
  }

  /** Das erste Lesezeichen auf eine Datei, mit `subpath` auf eine Stelle darin. */
  findFile(path: string, subpath?: string): FileBookmark | null {
    const found = this.getBookmarks().find(
      (item) =>
        isFileBookmark(item) && item.path === path && (item.subpath ?? '') === (subpath ?? ''),
    );
    return (found as FileBookmark | undefined) ?? null;
  }

  /** Das erste Lesezeichen auf einen Ordner. */
  findFolder(path: string): FolderBookmark | null {
    const found = this.getBookmarks().find((item) => isFolderBookmark(item) && item.path === path);
    return (found as FolderBookmark | undefined) ?? null;
  }

  /** Wo ein Eintrag steht; `null`, wenn er nicht (mehr) in der Liste ist. */
  placeOf(item: BookmarkItem): BookmarkPlace | null {
    const search = (items: BookmarkItem[], group: GroupBookmark | null): BookmarkPlace | null => {
      const index = items.indexOf(item);
      if (index >= 0) return { group, index };
      for (const child of items) {
        if (!isGroupBookmark(child)) continue;
        const place = search(child.items, child);
        if (place) return place;
      }
      return null;
    };
    return search(this.root, null);
  }

  /**
   * Fügt ein Lesezeichen ein, ohne Gruppe oben, ohne `index` am Ende. Ein Eintrag mit `ctime`
   * (etwa zum Wiederherstellen) behält ihn.
   */
  add<T extends NewBookmark | BookmarkItem>(
    item: T,
    group: GroupBookmark | null = null,
    index?: number,
  ): T & BookmarkItem {
    const entry = item as T & BookmarkItem;
    if (typeof entry.ctime !== 'number') entry.ctime = this.now();
    const target = group ? group.items : this.root;
    const at = index === undefined ? target.length : Math.max(0, Math.min(index, target.length));
    target.splice(at, 0, entry);
    this.changed();
    return entry;
  }

  /** Entfernt einen Eintrag samt Inhalt (bei Gruppen) und sagt, wo er stand. */
  remove(item: BookmarkItem): BookmarkPlace | null {
    const place = this.placeOf(item);
    if (!place) return null;
    (place.group ? place.group.items : this.root).splice(place.index, 1);
    this.changed();
    return place;
  }

  /** Setzt den eigenen Titel; leer nimmt ihn weg (außer bei Gruppen). */
  rename(item: BookmarkItem, title: string): void {
    const trimmed = title.trim();
    if (isGroupBookmark(item)) item.title = trimmed;
    else if (trimmed) item.title = trimmed;
    else delete item.title;
    this.changed();
  }

  /**
   * Verschiebt einen Eintrag in eine Gruppe (oder nach oben) an `index`. Eine Gruppe lässt sich
   * nicht in sich selbst oder ihre Untergruppen schieben.
   */
  move(item: BookmarkItem, group: GroupBookmark | null, index?: number): boolean {
    if (group && (group === item || (isGroupBookmark(item) && contains(item, group)))) return false;
    const place = this.placeOf(item);
    if (!place) return false;
    const source = place.group ? place.group.items : this.root;
    source.splice(place.index, 1);
    const target = group ? group.items : this.root;
    // Innerhalb derselben Liste verschiebt das Entfernen alle späteren Plätze um eins.
    const adjusted =
      index !== undefined && source === target && index > place.index ? index - 1 : index;
    const at =
      adjusted === undefined ? target.length : Math.max(0, Math.min(adjusted, target.length));
    target.splice(at, 0, item);
    this.changed();
    return true;
  }

  /** Wartet, bis alle angefangenen Schreibvorgänge fertig sind. */
  whenSaved(): Promise<void> {
    return this.writeQueue;
  }

  dispose(): void {
    this.unsubscribeVault?.();
  }

  private followRename(from: string, to: string): void {
    let touched = false;
    for (const item of this.getBookmarks()) {
      if (!isFileBookmark(item) && !isFolderBookmark(item)) continue;
      const path = renamedPath(item.path, from, to);
      if (path === null) continue;
      item.path = path;
      touched = true;
    }
    if (touched) this.changed();
  }

  private changed(): void {
    this.emit();
    const json = `${JSON.stringify({ items: this.root }, null, 2)}\n`;
    this.writeQueue = this.writeQueue
      .then(() => this.adapter.write(this.ownPath, json))
      .catch((error: unknown) => this.onError(error));
  }

  private emit(): void {
    this.events.emit({ type: 'changed' });
  }
}

function contains(group: GroupBookmark, candidate: GroupBookmark): boolean {
  return group.items.some(
    (item) => item === candidate || (isGroupBookmark(item) && contains(item, candidate)),
  );
}
