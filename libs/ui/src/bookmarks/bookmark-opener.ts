import { inject, Service } from '@angular/core';
import {
  isFileBookmark,
  isFolderBookmark,
  isSearchBookmark,
  isUrlBookmark,
  showNotice,
  type BookmarkItem,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { LinkNavigation } from '../links/link-navigation';
import { GlobalSearch } from '../search/global-search';
import { VaultSession } from '../session/vault-session';
import { removeBookmark } from './bookmark-actions';

/** Öffnet Lesezeichen, für die Ansicht „Lesezeichen“ und „Angeheftet“ in der Navigation. */
@Service()
export class BookmarkOpener {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly globalSearch = inject(GlobalSearch);

  /** Ob das Ziel fehlt, etwa weil die Notiz gelöscht wurde. Als Signal lesbar. */
  isMissing(item: BookmarkItem): boolean {
    this.session.treeVersion();
    const vault = this.session.vault();
    if (!vault) return false;
    if (isFileBookmark(item)) return vault.getFile(item.path) === null;
    if (isFolderBookmark(item)) return item.path !== '' && vault.getFolder(item.path) === null;
    return false;
  }

  /** Öffnet einen Eintrag, der keine Gruppe ist. */
  open(item: BookmarkItem, event: MouseEvent | KeyboardEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const { document, bookmarks } = workbench;
    if (isFileBookmark(item)) {
      if (this.isMissing(item)) {
        showNotice(document, t('bookmarks.missing', { path: item.path }), {
          action: {
            label: t('menu.removeBookmark'),
            run: () => {
              if (bookmarks) removeBookmark(bookmarks, document, item);
            },
          },
        });
        return;
      }
      this.navigation.openFile(item.path, event, item.subpath);
    } else if (isSearchBookmark(item)) {
      void this.globalSearch.open(item.query);
    } else if (isFolderBookmark(item)) {
      // Der Dateibaum kann noch nicht gezielt aufklappen; die Suche zeigt den Inhalt des Ordners.
      void this.globalSearch.open(`path:"${item.path}"`);
    } else if (isUrlBookmark(item)) {
      // Der Main-Prozess öffnet http(s)-Adressen im Standardbrowser.
      document.defaultView?.open(item.url);
    } else {
      showNotice(document, t('bookmarks.unsupported'));
    }
  }
}
