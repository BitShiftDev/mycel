import { currentProfile, t } from '@mycel/i18n';
import {
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import {
  CALENDAR_VIEW_TYPE,
  flattenBookmarks,
  INBOX_VIEW_TYPE,
  MAP_VIEW_TYPE,
  isFolderBookmark,
  revealInFileExplorer,
  TODAY_VIEW_TYPE,
  type BookmarkItem,
} from '@mycel/api-v2';
import { BookmarkOpener } from '../bookmarks/bookmark-opener';
import { bookmarkDetail, bookmarkIcon, bookmarkTitle } from '../bookmarks/bookmark-display';
import { OPEN_CALENDAR_COMMAND } from '../calendar/calendar-plugin';
import { NEW_NOTE_COMMAND } from '../file-explorer/file-explorer-plugin';
import { Icon } from '../icons/icon';
import { countInboxFiles } from '../inbox/inbox-folder';
import { carriesFiles, droppedFiles } from '../inbox/dropped-files';
import { OPEN_INBOX_COMMAND } from '../inbox/inbox-plugin';
import { OPEN_MAP_COMMAND } from '../map/map-ids';
import { SEARCH_FIELD_COMMAND } from '../search-field/search-field-plugin';
import { VaultSession } from '../session/vault-session';
import { OPEN_TODAY_PAGE_COMMAND } from '../today/today-plugin';
import { NEW_FROM_TEMPLATE_COMMAND } from '../templates/templates-plugin';
import { VaultProfile } from '../vault-switcher/vault-profile';

/** So viele Lesezeichen stehen unter „Angeheftet“; der Rest hinter „Alle … Lesezeichen“. */
export const MAX_PINNED = 6;
const BOOKMARKS_COMMAND = 'bookmarks:open';

/**
 * Kopf der Navigation in der neuen Oberfläche: Vault, Suche, neue Notiz, die eigenen Seiten und die
 * Lesezeichen als „Angeheftet“, alles mit Text statt nur mit Symbol. Darunter folgen in derselben
 * Spalte die Tabs der linken Seitenleiste und die Knöpfe der Ribbon-Leiste; deren DOM bleibt für
 * Plugins, wie es ist, design.css ordnet es nur anders an.
 */
@Component({
  selector: 'my-navigation',
  imports: [Icon, VaultProfile],
  template: `
    <my-vault-profile />
    <div class="mycel-nav-actions">
      <button
        type="button"
        class="mycel-nav-button mod-search"
        [attr.data-tooltip-command]="searchCommand"
        (click)="run(searchCommand)"
      >
        <span myIcon="search" aria-hidden="true"></span>{{ t('navigation.search') }}
      </button>
      <button type="button" class="mycel-nav-button" (click)="run(newNoteCommand)">
        {{ t('navigation.new') }}
      </button>
      @if (offersTemplates()) {
        <button
          type="button"
          class="mycel-nav-button mod-icon"
          [attr.aria-label]="t('commands.newFromTemplate')"
          (click)="run(templateCommand)"
        >
          <span myIcon="layout-template" aria-hidden="true"></span>
        </button>
      }
    </div>
    <button
      type="button"
      class="mycel-nav-row mod-today"
      [class.is-active]="openPage() === todayPage"
      (click)="run(todayCommand)"
    >
      <span myIcon="calendar" aria-hidden="true"></span>
      <span class="mycel-nav-row-title">{{ t('views.today') }}</span>
    </button>
    <button
      type="button"
      class="mycel-nav-row mod-calendar"
      [class.is-active]="openPage() === calendarPage"
      (click)="run(calendarCommand)"
    >
      <span myIcon="calendar-days" aria-hidden="true"></span>
      <span class="mycel-nav-row-title">{{ t('views.calendar') }}</span>
    </button>
    <button
      type="button"
      class="mycel-nav-row mod-inbox"
      [class.is-active]="openPage() === inboxPage"
      [class.is-drop-target]="isOverInbox()"
      (click)="run(inboxCommand)"
      (dragover)="dragOverInbox($event)"
      (dragleave)="isOverInbox.set(false)"
      (drop)="dropOnInbox($event)"
    >
      <span myIcon="inbox" aria-hidden="true"></span>
      <span class="mycel-nav-row-title">{{ t('views.inbox') }}</span>
      @if (inboxCount(); as count) {
        <span class="mycel-nav-row-count" [attr.aria-label]="t('navigation.waiting', { count })">{{
          count
        }}</span>
      }
    </button>
    <button
      type="button"
      class="mycel-nav-row mod-map"
      [class.is-active]="openPage() === mapPage"
      [attr.data-tooltip-command]="mapCommand"
      (click)="run(mapCommand)"
    >
      <span myIcon="graph-local" aria-hidden="true"></span>
      <span class="mycel-nav-row-title">{{ t('views.map') }}</span>
    </button>
    @if (pinned().length > 0) {
      <section class="mycel-nav-pinned" aria-labelledby="mycel-nav-pinned-title">
        <div class="mycel-nav-heading" id="mycel-nav-pinned-title">{{ t('tabs.pinned') }}</div>
        @for (item of shown(); track item) {
          <button
            type="button"
            class="mycel-nav-row"
            [class.is-active]="isActive(item)"
            [class.is-missing]="opener.isMissing(item)"
            [attr.title]="detail(item) || null"
            (click)="open(item, $event)"
            (auxclick)="open(item, $event)"
          >
            <span [myIcon]="icon(item)" aria-hidden="true"></span>
            <span class="mycel-nav-row-title">{{ title(item) }}</span>
          </button>
        }
        <button type="button" class="mycel-nav-row mod-more" (click)="run(bookmarksCommand)">
          {{
            pinned().length > shown().length
              ? t('navigation.allBookmarksCount', { count: pinned().length })
              : t('navigation.allBookmarks')
          }}
        </button>
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-navigation' },
})
export class Navigation {
  private readonly session = inject(VaultSession);
  private readonly injector = inject(Injector);
  protected readonly t = t;
  protected readonly opener = inject(BookmarkOpener);
  /** Zählt Änderungen an den Lesezeichen. */
  private readonly version = signal(0);

  protected readonly searchCommand = SEARCH_FIELD_COMMAND;
  protected readonly newNoteCommand = NEW_NOTE_COMMAND;
  protected readonly todayCommand = OPEN_TODAY_PAGE_COMMAND;
  protected readonly templateCommand = NEW_FROM_TEMPLATE_COMMAND;
  protected readonly calendarCommand = OPEN_CALENDAR_COMMAND;
  protected readonly inboxCommand = OPEN_INBOX_COMMAND;
  protected readonly mapCommand = OPEN_MAP_COMMAND;
  protected readonly bookmarksCommand = BOOKMARKS_COMMAND;
  protected readonly todayPage = TODAY_VIEW_TYPE;
  protected readonly calendarPage = CALENDAR_VIEW_TYPE;
  protected readonly inboxPage = INBOX_VIEW_TYPE;
  protected readonly mapPage = MAP_VIEW_TYPE;

  /** Vorlagen bringt Mycel nur im Profil „Arbeit“ mit; das Profil wechselt mit dem Vault. */
  protected readonly offersTemplates = computed(
    () => this.session.workbench() !== null && currentProfile() === 'work',
  );

  protected readonly title = bookmarkTitle;
  protected readonly detail = bookmarkDetail;
  protected readonly icon = bookmarkIcon;

  private readonly store = computed(() => this.session.workbench()?.bookmarks ?? null);
  /** Alle Lesezeichen ohne ihre Gruppen, in der Reihenfolge der Ansicht „Lesezeichen“. */
  protected readonly pinned = computed(() => {
    this.version();
    return flattenBookmarks(this.store()?.items ?? []);
  });
  protected readonly shown = computed(() => this.pinned().slice(0, MAX_PINNED));

  protected readonly inboxCount = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return vault ? countInboxFiles(vault) : 0;
  });
  /** Art der Ansicht im zuletzt aktiven Tab, damit „Heute“, „Eingang“ und „Karte“ hervorgehoben sind. */
  protected readonly openPage = computed(() => {
    this.session.layout();
    return this.session.workspace()?.getMostRecentContentLeaf()?.model.view.type ?? null;
  });
  /** Dateien von außerhalb schweben über „Eingang“. */
  protected readonly isOverInbox = signal(false);

  constructor() {
    effect((onCleanup) => {
      const store = this.store();
      if (!store) return;
      onCleanup(store.on(() => this.version.update((version) => version + 1)));
    });
  }

  protected isActive(item: BookmarkItem): boolean {
    return !item['subpath'] && item['path'] === this.session.layout()?.activeFile;
  }

  protected open(item: BookmarkItem, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const workspace = this.session.workspace();
    // Der Dateibaum steht direkt darunter; ein Ordner klappt dort auf.
    if (workspace && isFolderBookmark(item) && !this.opener.isMissing(item)) {
      void revealInFileExplorer(workspace, item.path);
    } else {
      this.opener.open(item, event);
    }
  }

  protected dragOverInbox(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.isOverInbox.set(true);
  }

  protected dropOnInbox(event: DragEvent): void {
    this.isOverInbox.set(false);
    if (!carriesFiles(event)) return;
    event.preventDefault();
    const dropped = droppedFiles(event);
    this.run(OPEN_INBOX_COMMAND);
    // Erst bei Bedarf geladen, damit das Startbundle klein bleibt.
    void import('../inbox/inbox-actions').then(({ InboxActions }) =>
      this.injector.get(InboxActions).add(dropped),
    );
  }

  protected run(commandId: string): void {
    this.session.workbench()?.commands.execute(commandId);
  }
}
