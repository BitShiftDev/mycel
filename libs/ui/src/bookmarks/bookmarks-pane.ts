import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import {
  isFileBookmark,
  isFolderBookmark,
  isGroupBookmark,
  isSearchBookmark,
  isUrlBookmark,
  Menu,
  showNotice,
  type BookmarkItem,
  type Bookmarks,
  type GroupBookmark,
  type HoverParent,
} from '@mycel/api-v2';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { GlobalSearch } from '../search/global-search';
import { VaultSession } from '../session/vault-session';
import { removeBookmark, toggleFileBookmark } from './bookmark-actions';
import { bookmarkDetail, bookmarkIcon, bookmarkTitle } from './bookmark-display';
import {
  bookmarkGroups,
  bookmarkRows,
  containsBookmark,
  dropPosition,
  type BookmarkRow,
  type DropPosition,
} from './bookmark-tree';

/** Quelle der Hover-Links aus den Lesezeichen, für die Seitenvorschau. */
export const BOOKMARKS_HOVER_SOURCE = 'bookmarks';

interface DropTarget {
  /** Zeile unter dem Zeiger; `null` für die freie Fläche unter der Liste. */
  readonly item: BookmarkItem | null;
  readonly position: DropPosition;
}

/**
 * Inhalt der View „Lesezeichen“ (Bauplan 5, P4: bookmarks): Notizen, Überschriften, Ordner, Suchen
 * und Adressen in Gruppen.
 *
 * Bedienung nach den Leitlinien: Setzen und Anlegen haben Knöpfe in der Kopfzeile, Entfernen
 * passiert sofort mit Rückgängig, Umbenennen direkt in der Zeile. Umsortieren geht per Ziehen mit
 * sichtbarer Ablagelinie und ebenso über das Kontextmenü (auch per Tastatur mit der Menütaste).
 */
@Component({
  selector: 'my-bookmarks-pane',
  imports: [Icon],
  templateUrl: './bookmarks-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'bookmarks link-pane' },
})
export class BookmarksPane {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly globalSearch = inject(GlobalSearch);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly hoverParent: HoverParent = { hoverPopover: null };

  /** Zählt Änderungen an den Lesezeichen. */
  private readonly version = signal(0);
  private readonly collapsed = signal<ReadonlySet<BookmarkItem>>(new Set());
  protected readonly editing = signal<BookmarkItem | null>(null);
  protected readonly dropTarget = signal<DropTarget | null>(null);
  private dragged: BookmarkItem | null = null;

  protected readonly store = computed<Bookmarks | null>(
    () => this.session.workbench()?.bookmarks ?? null,
  );

  protected readonly rows = computed(() => {
    this.version();
    return bookmarkRows(this.store()?.items ?? [], this.collapsed());
  });

  protected readonly hasGroups = computed(() =>
    this.rows().some((row) => isGroupBookmark(row.item)),
  );

  protected readonly allCollapsed = computed(() => {
    this.version();
    const groups = bookmarkGroups(this.store()?.items ?? []);
    return groups.length > 0 && groups.every(({ group }) => this.collapsed().has(group));
  });

  /** Datei der aktiven Notiz, für den Knopf „Lesezeichen setzen“. */
  protected readonly activePath = computed(() => {
    this.session.layout();
    return this.session.workspace()?.getActiveFile() ?? null;
  });

  protected readonly activeBookmarked = computed(() => {
    this.version();
    const path = this.activePath();
    return path !== null && this.store()?.findFile(path) != null;
  });

  constructor() {
    effect((onCleanup) => {
      const store = this.store();
      if (!store) return;
      onCleanup(store.on(() => this.version.update((version) => version + 1)));
    });
    afterRenderEffect(() => {
      if (!this.editing()) return;
      const input = this.host.nativeElement.querySelector<HTMLInputElement>('.bookmark-rename');
      if (input && input.ownerDocument.activeElement !== input) {
        input.focus();
        input.select();
      }
    });
    inject(DestroyRef).onDestroy(() => this.hoverParent.hoverPopover?.hide());
  }

  protected title(item: BookmarkItem): string {
    return bookmarkTitle(item);
  }

  protected detail(item: BookmarkItem): string {
    return bookmarkDetail(item);
  }

  protected icon(item: BookmarkItem): string {
    return bookmarkIcon(item);
  }

  protected isGroup(item: BookmarkItem): item is GroupBookmark {
    return isGroupBookmark(item);
  }

  protected isCollapsed(item: BookmarkItem): boolean {
    return this.collapsed().has(item);
  }

  /** Ob das Ziel fehlt, etwa weil die Notiz gelöscht wurde. */
  protected isMissing(item: BookmarkItem): boolean {
    this.session.treeVersion();
    const vault = this.session.vault();
    if (!vault) return false;
    if (isFileBookmark(item)) return vault.getFile(item.path) === null;
    if (isFolderBookmark(item)) return item.path !== '' && vault.getFolder(item.path) === null;
    return false;
  }

  protected dropClass(item: BookmarkItem | null, position: DropPosition): boolean {
    const target = this.dropTarget();
    return target !== null && target.item === item && target.position === position;
  }

  protected toggle(item: BookmarkItem): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  }

  protected toggleAll(): void {
    const groups = bookmarkGroups(this.store()?.items ?? []).map(({ group }) => group);
    this.collapsed.set(new Set(this.allCollapsed() ? [] : groups));
  }

  protected toggleActive(): void {
    const store = this.store();
    const path = this.activePath();
    if (store && path) toggleFileBookmark(store, this.document, path);
  }

  protected addGroup(): void {
    const store = this.store();
    if (!store) return;
    const group = store.add({ type: 'group', title: 'Neue Gruppe', items: [] });
    this.editing.set(group);
  }

  protected open(item: BookmarkItem, event: MouseEvent | KeyboardEvent): void {
    if (event instanceof MouseEvent && event.type === 'auxclick' && event.button !== 1) return;
    if (isGroupBookmark(item)) {
      this.toggle(item);
    } else if (isFileBookmark(item)) {
      if (this.isMissing(item)) {
        showNotice(this.document, `„${item.path}“ gibt es nicht mehr.`, {
          action: { label: 'Lesezeichen entfernen', run: () => this.remove(item) },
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
      this.document.defaultView?.open(item.url);
    } else {
      showNotice(this.document, 'Diese Art Lesezeichen kann Mycel noch nicht öffnen.');
    }
  }

  protected preview(item: BookmarkItem, event: MouseEvent): void {
    if (!isFileBookmark(item) || this.isMissing(item)) return;
    this.navigation.hover(
      event,
      BOOKMARKS_HOVER_SOURCE,
      this.hoverParent,
      item.path + (item.subpath ?? ''),
    );
  }

  protected remove(item: BookmarkItem): void {
    const store = this.store();
    if (store) removeBookmark(store, this.document, item);
  }

  protected commitRename(item: BookmarkItem, event: Event): void {
    if (this.editing() !== item) return;
    this.editing.set(null);
    const store = this.store();
    if (store && event.target instanceof HTMLInputElement) store.rename(item, event.target.value);
  }

  protected cancelRename(): void {
    this.editing.set(null);
  }

  protected showMenu(row: BookmarkRow, event: MouseEvent): void {
    const workbench = this.session.workbench();
    const store = this.store();
    if (!workbench || !store) return;
    event.preventDefault();
    const { item, parent } = row;
    const siblings = parent ? parent.items : store.items;
    const index = siblings.indexOf(item);
    const menu = new Menu(workbench.icons);
    if (!isGroupBookmark(item)) {
      menu.addItem({ title: 'Öffnen', icon: 'arrow-right', onClick: (e) => this.open(item, e) });
    }
    menu
      .addItem({
        title: isGroupBookmark(item) ? 'Gruppe umbenennen' : 'Titel ändern',
        icon: 'pencil',
        onClick: () => this.editing.set(item),
      })
      .addSeparator()
      .addItem({
        title: 'Nach oben',
        icon: 'arrow-up',
        disabled: index <= 0,
        onClick: () => store.move(item, parent, index - 1),
      })
      .addItem({
        title: 'Nach unten',
        icon: 'arrow-down',
        disabled: index >= siblings.length - 1,
        onClick: () => store.move(item, parent, index + 2),
      });
    if (parent) {
      menu.addItem({
        title: 'Aus der Gruppe nehmen',
        icon: 'arrow-left',
        onClick: () => store.move(item, null),
      });
    }
    for (const { group } of bookmarkGroups(store.items)) {
      if (group === parent || group === item) continue;
      if (isGroupBookmark(item) && containsBookmark(item, group)) continue;
      menu.addItem({
        title: `In „${bookmarkTitle(group)}“ verschieben`,
        icon: 'folder',
        onClick: () => store.move(item, group),
      });
    }
    menu
      .addSeparator()
      .addItem({
        title: isGroupBookmark(item) ? 'Gruppe entfernen' : 'Lesezeichen entfernen',
        icon: 'trash-2',
        warning: true,
        onClick: () => this.remove(item),
      })
      .showAtMouseEvent(event);
  }

  protected startDrag(item: BookmarkItem, event: DragEvent): void {
    if (this.editing()) {
      event.preventDefault();
      return;
    }
    this.dragged = item;
    event.dataTransfer?.setData('text/plain', bookmarkTitle(item));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(item: BookmarkItem | null, event: DragEvent): void {
    const dragged = this.dragged;
    if (!dragged) return;
    event.stopPropagation();
    if (item === dragged || (item && isGroupBookmark(dragged) && containsBookmark(dragged, item))) {
      this.dropTarget.set(null);
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const position =
      item && event.currentTarget instanceof HTMLElement
        ? dropPosition(
            event.clientY - event.currentTarget.getBoundingClientRect().top,
            event.currentTarget.offsetHeight,
            isGroupBookmark(item),
          )
        : 'after';
    const current = this.dropTarget();
    if (current?.item !== item || current.position !== position) {
      this.dropTarget.set({ item, position });
    }
  }

  protected drop(event: DragEvent): void {
    const dragged = this.dragged;
    const target = this.dropTarget();
    const store = this.store();
    this.endDrag();
    if (!dragged || !target || !store) return;
    event.preventDefault();
    event.stopPropagation();
    if (!target.item) {
      store.move(dragged, null);
      return;
    }
    if (target.position === 'inside' && isGroupBookmark(target.item)) {
      store.move(dragged, target.item);
      // Aufklappen, damit man sieht, wo der Eintrag gelandet ist.
      this.collapsed.update((current) => {
        const next = new Set(current);
        next.delete(target.item as BookmarkItem);
        return next;
      });
      return;
    }
    const place = store.placeOf(target.item);
    if (!place) return;
    store.move(dragged, place.group, place.index + (target.position === 'after' ? 1 : 0));
  }

  protected endDrag(): void {
    this.dragged = null;
    this.dropTarget.set(null);
  }

  private get document(): Document {
    return this.host.nativeElement.ownerDocument;
  }
}
