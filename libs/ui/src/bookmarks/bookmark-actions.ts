import {
  isGroupBookmark,
  showNotice,
  type BookmarkItem,
  type Bookmarks,
  type NewBookmark,
} from '@mycel/api-v2';
import { bookmarkTitle } from './bookmark-display';

/**
 * Entfernt ein Lesezeichen sofort und bietet Rückgängig an, statt vorher zu fragen (Leitlinie
 * „Rückgängig statt Rückfrage“). Rückgängig legt es an dieselbe Stelle zurück, solange die
 * Gruppe noch besteht.
 */
export function removeBookmark(bookmarks: Bookmarks, document: Document, item: BookmarkItem): void {
  const place = bookmarks.remove(item);
  if (!place) return;
  const count = isGroupBookmark(item) ? item.items.length : 0;
  const what = isGroupBookmark(item)
    ? `Gruppe „${item.title}“${count > 0 ? ` mit ${count} ${count === 1 ? 'Eintrag' : 'Einträgen'}` : ''}`
    : `„${bookmarkTitle(item)}“`;
  showNotice(document, `${what} aus den Lesezeichen entfernt.`, {
    action: {
      label: 'Rückgängig',
      run: () => {
        const group = place.group && bookmarks.placeOf(place.group) ? place.group : null;
        bookmarks.add(item, group, group === place.group ? place.index : undefined);
      },
    },
  });
}

/** Setzt ein Lesezeichen und meldet es kurz, mit Rückgängig. */
export function addBookmark(bookmarks: Bookmarks, document: Document, item: NewBookmark): void {
  const added = bookmarks.add(item);
  showNotice(document, `„${bookmarkTitle(added)}“ zu den Lesezeichen hinzugefügt.`, {
    action: { label: 'Rückgängig', run: () => bookmarks.remove(added) },
  });
}

/**
 * Schaltet das Lesezeichen auf eine Datei oder eine Stelle darin um: setzen, wenn es fehlt,
 * sonst entfernen. Ein Befehl für beides, damit man nicht erst nachsehen muss, ob es schon da ist.
 */
export function toggleFileBookmark(
  bookmarks: Bookmarks,
  document: Document,
  path: string,
  subpath?: string,
): void {
  const existing = bookmarks.findFile(path, subpath);
  if (existing) removeBookmark(bookmarks, document, existing);
  else addBookmark(bookmarks, document, { type: 'file', path, ...(subpath ? { subpath } : {}) });
}

/** Wie {@link toggleFileBookmark}, für einen Ordner. */
export function toggleFolderBookmark(bookmarks: Bookmarks, document: Document, path: string): void {
  const existing = bookmarks.findFolder(path);
  if (existing) removeBookmark(bookmarks, document, existing);
  else addBookmark(bookmarks, document, { type: 'folder', path });
}
