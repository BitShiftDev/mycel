import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import { Menu, type HoverParent } from '@mycel/api-v2';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { LiveSearch } from './live-search';
import {
  SEARCH_SORT_LABELS,
  searchResultItems,
  type ExcerptItem,
  type SearchResultItem,
  type SearchSortOrder,
} from './search-results';

/** Quelle der Hover-Links aus der Trefferliste, für die Seitenvorschau. */
export const SEARCH_HOVER_SOURCE = 'search';

/** Kurzhilfe bei leerer Abfrage; ein Klick setzt den Operator ins Suchfeld. */
const OPERATOR_HINTS: readonly { readonly operator: string; readonly description: string }[] = [
  { operator: 'path:', description: 'im Pfad' },
  { operator: 'file:', description: 'im Dateinamen' },
  { operator: 'tag:', description: 'Tag' },
  { operator: 'line:', description: 'in derselben Zeile' },
  { operator: 'section:', description: 'im selben Abschnitt' },
  { operator: 'task-todo:', description: 'in offenen Aufgaben' },
  { operator: 'match-case:', description: 'Schreibweise beachten' },
  { operator: '[status:]', description: 'Eigenschaft' },
];

/**
 * Inhalt der View „Suche“ (Bauplan 5, P2: Volltextsuche mit Operatoren). Gesucht wird im
 * Index-Worker; die Liste folgt Eingabe und Änderungen im Vault. Klassen wie in der Theme-Doku
 * (`search-input-container`, `search-result`, `search-result-file-matched-text` …).
 */
@Component({
  selector: 'my-search-pane',
  templateUrl: './search-pane.html',
  imports: [Icon],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'search-pane link-pane' },
})
export class SearchPane implements OnDestroy {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private readonly live = new LiveSearch();

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  protected readonly query = signal('');
  protected readonly matchCase = signal(false);
  private readonly sortOrder = signal<SearchSortOrder>('name-asc');
  private readonly collapsed = signal<ReadonlySet<string>>(new Set());
  private readonly allCollapsed = signal(false);

  protected readonly operatorHints = OPERATOR_HINTS;
  protected readonly available = computed(() => this.session.search() !== null);
  protected readonly searching = this.live.searching;
  protected readonly error = this.live.error;

  protected readonly results = computed<readonly SearchResultItem[]>(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    if (!vault) return [];
    return searchResultItems(this.live.hits(), (path) => vault.getFile(path), this.sortOrder());
  });
  protected readonly total = computed(() =>
    this.results().reduce((sum, item) => sum + item.matchCount, 0),
  );

  constructor() {
    // Neu suchen bei Eingabe, Optionen und jeder Änderung im Index.
    effect(() => {
      const search = this.session.search();
      const query = this.query().trim();
      const matchCase = this.matchCase();
      this.session.metadataVersion();
      untracked(() =>
        this.live.schedule(
          search && query !== '' ? () => search.search(query, { matchCase }) : null,
        ),
      );
    });
  }

  ngOnDestroy(): void {
    this.live.dispose();
    this.hoverParent.hoverPopover?.hide();
  }

  /** Setzt die Abfrage von außen, etwa für einen Klick auf einen Tag. */
  setQuery(query: string): void {
    this.query.set(query);
  }

  focusInput(): void {
    const input = this.input().nativeElement;
    input.focus();
    input.select();
  }

  protected updateQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected searchNow(): void {
    const search = this.session.search();
    const query = this.query().trim();
    const matchCase = this.matchCase();
    this.live.schedule(search && query ? () => search.search(query, { matchCase }) : null, true);
  }

  protected clearQuery(): void {
    this.setQuery('');
    this.focusInput();
  }

  protected insertOperator(operator: string): void {
    const query = this.query();
    const separator = query === '' || query.endsWith(' ') ? '' : ' ';
    const next = `${query}${separator}${operator}`;
    this.setQuery(next);
    const input = this.input().nativeElement;
    // Der Wert kommt sonst erst mit der nächsten Änderungserkennung ins Feld.
    input.value = next;
    input.focus();
    // Bei `[status:]` landet der Cursor vor der schließenden Klammer.
    const caret = next.length - (operator.endsWith(']') ? 1 : 0);
    input.setSelectionRange(caret, caret);
  }

  protected toggleMatchCase(): void {
    this.matchCase.update((value) => !value);
  }

  protected showSortMenu(event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const menu = new Menu(workbench.icons);
    for (const [order, title] of Object.entries(SEARCH_SORT_LABELS)) {
      const current = order === this.sortOrder();
      menu.addItem({
        title,
        ...(current ? { icon: 'check' } : {}),
        onClick: () => this.sortOrder.set(order as SearchSortOrder),
      });
    }
    menu.showAtMouseEvent(event);
  }

  protected toggleAll(): void {
    const collapse = !this.allCollapsed();
    this.allCollapsed.set(collapse);
    this.collapsed.set(new Set(collapse ? this.results().map((item) => item.path) : []));
  }

  protected isCollapsed(item: SearchResultItem): boolean {
    return this.collapsed().has(item.path);
  }

  protected toggle(item: SearchResultItem): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(item.path)) next.add(item.path);
      return next;
    });
  }

  protected openFile(item: SearchResultItem, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.openFile(item.path, event);
  }

  protected revealExcerpt(item: SearchResultItem, excerpt: ExcerptItem, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.navigation.revealRange(item.path, excerpt.from, excerpt.to, event);
  }

  protected previewFile(item: SearchResultItem, event: MouseEvent): void {
    this.navigation.hover(event, SEARCH_HOVER_SOURCE, this.hoverParent, item.path);
  }
}
