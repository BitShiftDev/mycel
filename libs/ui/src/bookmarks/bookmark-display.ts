import {
  isFileBookmark,
  isFolderBookmark,
  isGroupBookmark,
  isSearchBookmark,
  isUrlBookmark,
  type BookmarkItem,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';

function baseName(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.endsWith('.md') ? name.slice(0, -3) : name;
}

/** Ordner einer Datei; leer im Stamm. */
function folderOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}

/**
 * Angezeigter Name: der eigene Titel, sonst Überschrift, Block, Dateiname, Ordnername,
 * Suchbegriff oder Adresse.
 */
export function bookmarkTitle(item: BookmarkItem): string {
  if (typeof item.title === 'string' && item.title) return item.title;
  if (isGroupBookmark(item)) return t('bookmarks.group');
  if (isFileBookmark(item)) {
    const subpath = item.subpath?.replace(/^#/, '') ?? '';
    return subpath ? subpath : baseName(item.path);
  }
  if (isFolderBookmark(item)) return item.path ? baseName(item.path) : 'Vault';
  if (isSearchBookmark(item)) return item.query;
  if (isUrlBookmark(item)) return item.url;
  return item.type;
}

/** Zweite, leisere Angabe: wo die Notiz liegt, zu welcher Notiz eine Überschrift gehört. */
export function bookmarkDetail(item: BookmarkItem): string {
  if (isFileBookmark(item)) {
    return item.subpath ? baseName(item.path) : folderOf(item.path);
  }
  if (isFolderBookmark(item)) return folderOf(item.path);
  return '';
}

/** Icon je Art; unbekannte Arten (etwa `graph`) bekommen das allgemeine Lesezeichen. */
export function bookmarkIcon(item: BookmarkItem): string {
  if (isFileBookmark(item)) {
    if (item.subpath?.startsWith('#^')) return 'corner-down-right';
    if (item.subpath) return 'heading';
    return item.path.endsWith('.md') ? 'file-text' : 'file';
  }
  if (isFolderBookmark(item)) return 'folder';
  if (isSearchBookmark(item)) return 'search';
  if (isUrlBookmark(item)) return 'globe';
  return 'bookmark';
}
