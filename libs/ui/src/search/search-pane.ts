import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import { Menu, type HoverParent } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { MascotImage } from '../mascot/mascot-image';
import { PdfSearchStatus } from '../pdf/pdf-search-status';
import { VaultSession } from '../session/vault-session';
import { LiveSearch } from './live-search';
import {
  SEARCH_SORT_LABELS,
  searchResultItems,
  type ExcerptItem,
  type SearchResultItem,
  type SearchSortOrder,
} from './search-results';
import { SEARCH_HOVER_SOURCE } from './search-ids';
import {
  buildOffsets,
  estimateItemHeight,
  extendWindow,
  visibleWindow,
  WINDOW_FALLBACK_VIEWPORT_PX,
} from './search-window';

/** So viele Dateien kommen dazu, wenn der Tastaturfokus das Ende des Fensters erreicht. */
const FOCUS_EXTEND_ITEMS = 25;
/** Höhen, die weniger als das abweichen, gelten als gleich (Teile von Pixeln beim Umbruch). */
const HEIGHT_TOLERANCE_PX = 1;

/** Kurzhilfe bei leerer Abfrage; ein Klick setzt den Operator ins Suchfeld. */
const OPERATOR_HINTS: readonly { readonly operator: string; readonly description: string }[] = [
  { operator: 'path:', description: t('search.inPath') },
  { operator: 'file:', description: t('search.inFileName') },
  { operator: 'tag:', description: t('search.tag') },
  { operator: 'line:', description: t('search.inLine') },
  { operator: 'section:', description: t('search.inSection') },
  { operator: 'task-todo:', description: t('search.inOpenTasks') },
  { operator: 'match-case:', description: t('search.caseSensitive') },
  { operator: '[status:]', description: t('search.property') },
];

/**
 * Inhalt der View „Suche“ (Bauplan 5, P2: Volltextsuche mit Operatoren). Gesucht wird im
 * Index-Worker; die Liste folgt Eingabe und Änderungen im Vault. Klassen wie in der Theme-Doku
 * (`search-input-container`, `search-result`, `search-result-file-matched-text` …).
 */
@Component({
  selector: 'my-search-pane',
  templateUrl: './search-pane.html',
  imports: [Icon, MascotImage],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'search-pane link-pane', '(scroll)': 'onScroll()' },
})
export class SearchPane implements OnDestroy {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly pdfs = inject(PdfSearchStatus);
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private readonly live = new LiveSearch();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private resizeObserver: ResizeObserver | null = null;

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');
  private readonly resultsEl = viewChild<ElementRef<HTMLElement>>('resultsEl');

  protected readonly query = signal('');
  protected readonly matchCase = signal(false);
  private readonly sortOrder = signal<SearchSortOrder>('name-asc');
  private readonly collapsed = signal<ReadonlySet<string>>(new Set());
  private readonly allCollapsed = signal(false);

  protected readonly operatorHints = OPERATOR_HINTS;
  protected readonly available = computed(() => this.session.search() !== null);
  protected readonly searching = this.live.searching;
  protected readonly error = this.live.error;
  /**
   * Der Index läuft nach dem Öffnen im Hintergrund (bei 10.000 Notizen rund 18 s); bis dahin
   * fehlen Treffer. Das steht über der Liste, statt dass die Suche still zu wenig findet.
   */
  protected readonly indexing = this.session.indexing;
  /** PDFs, die noch gelesen werden; auch deren Treffer fehlen bis dahin. */
  protected readonly waitingPdfs = this.pdfs.waiting;

  protected readonly results = computed<readonly SearchResultItem[]>(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    if (!vault) return [];
    return searchResultItems(this.live.hits(), (path) => vault.getFile(path), this.sortOrder());
  });
  protected readonly total = computed(() =>
    this.results().reduce((sum, item) => sum + item.matchCount, 0),
  );

  // Fensterung (siehe search-window.ts): Nur Dateien im Sichtbereich stehen im DOM.
  private readonly scrollTop = signal(0);
  private readonly viewportHeight = signal(0);
  /** Obere Kante der Liste im scrollbaren Bereich, in Pixeln. */
  private readonly listTop = signal(0);
  /** Zählt gemessene Höhen hoch, damit die Schätzung neu rechnet. */
  private readonly heightsVersion = signal(0);
  /** Gemessene Höhen je Datei; mit jeder neuen Trefferliste beginnt sie leer. */
  private readonly measured = computed(() => {
    this.results();
    return new Map<string, number>();
  });
  /** Bis hierhin wird gezeichnet, weil der Tastaturfokus dort angekommen ist. */
  private readonly focusEnd = linkedSignal<readonly SearchResultItem[], number>({
    source: this.results,
    computation: () => 0,
  });
  private readonly offsets = computed(() => {
    const items = this.results();
    const collapsed = this.collapsed();
    const measured = this.measured();
    this.heightsVersion();
    return buildOffsets(
      items.length,
      (index) =>
        measured.get((items[index] as SearchResultItem).path) ??
        estimateItemHeight(
          items[index] as SearchResultItem,
          collapsed.has((items[index] as SearchResultItem).path),
        ),
    );
  });
  protected readonly resultWindow = computed(() => {
    const top = Math.max(0, this.scrollTop() - this.listTop());
    const height = this.viewportHeight() || WINDOW_FALLBACK_VIEWPORT_PX;
    const offsets = this.offsets();
    return extendWindow(offsets, visibleWindow(offsets, top, top + height), this.focusEnd());
  });
  protected readonly visibleResults = computed(() => {
    const { start, end } = this.resultWindow();
    return this.results().slice(start, end);
  });

  constructor() {
    afterNextRender(() => {
      this.syncViewport();
      if (typeof ResizeObserver === 'undefined') return;
      this.resizeObserver = new ResizeObserver(() => this.syncViewport());
      this.resizeObserver.observe(this.host);
    });
    // Nach jeder Änderung des Fensters die gezeichneten Dateien messen: Aus den Schätzungen
    // werden echte Höhen, und das Polster davor und danach stimmt.
    afterRenderEffect(() => {
      this.resultWindow();
      const container = this.resultsEl()?.nativeElement;
      if (container) untracked(() => this.measure(container));
    });
    // Neu suchen bei Eingabe, Optionen und jeder Änderung im Index.
    effect(() => {
      const search = this.session.search();
      const query = this.query().trim();
      const matchCase = this.matchCase();
      this.session.metadataVersion();
      this.pdfs.version();
      untracked(() =>
        this.live.schedule(
          search && query !== '' ? () => search.search(query, { matchCase }) : null,
        ),
      );
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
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

  protected onScroll(): void {
    this.scrollTop.set(this.host.scrollTop);
  }

  /** Der Tastaturfokus an den letzten gezeichneten Dateien holt weitere dazu, Tab kommt so weiter. */
  protected onFocusIn(event: FocusEvent): void {
    const container = this.resultsEl()?.nativeElement;
    const item = (event.target as Element | null)?.closest('.search-result');
    if (!container || !item) return;
    const index =
      this.resultWindow().start + Array.prototype.indexOf.call(container.children, item);
    if (index >= this.resultWindow().end - 2) this.focusEnd.set(index + FOCUS_EXTEND_ITEMS);
  }

  private syncViewport(): void {
    this.viewportHeight.set(this.host.clientHeight);
    this.scrollTop.set(this.host.scrollTop);
  }

  /**
   * Liest die Höhe der gezeichneten Dateien aus dem Abstand ihrer oberen Kanten (so zählt auch der
   * Außenabstand mit). Die letzte hat keinen Nachbarn und bleibt bei der Schätzung, bis das
   * Fenster sich weiterbewegt hat. Ohne Layout (Höhe 0, etwa in Tests) gibt es nichts zu lesen.
   */
  private measure(container: HTMLElement): void {
    const hostTop = this.host.getBoundingClientRect().top;
    const containerRect = container.getBoundingClientRect();
    const listTop = containerRect.top - hostTop + this.host.scrollTop;
    if (Math.abs(listTop - this.listTop()) > HEIGHT_TOLERANCE_PX) this.listTop.set(listTop);
    const { start, end } = this.resultWindow();
    const items = this.results();
    const elements = container.children;
    if (elements.length !== end - start) return;
    const measured = this.measured();
    let changed = false;
    for (let k = 0; k + 1 < elements.length; k++) {
      const height =
        (elements[k + 1] as HTMLElement).getBoundingClientRect().top -
        (elements[k] as HTMLElement).getBoundingClientRect().top;
      const item = items[start + k];
      if (!item || !(height > 0)) continue;
      const known = measured.get(item.path);
      if (known !== undefined && Math.abs(known - height) <= HEIGHT_TOLERANCE_PX) continue;
      measured.set(item.path, height);
      changed = true;
    }
    if (changed) this.heightsVersion.update((version) => version + 1);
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
    this.measured().clear();
    this.collapsed.set(new Set(collapse ? this.results().map((item) => item.path) : []));
  }

  protected isCollapsed(item: SearchResultItem): boolean {
    return this.collapsed().has(item.path);
  }

  protected toggle(item: SearchResultItem): void {
    this.measured().delete(item.path);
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
    if (excerpt.page === undefined) {
      void this.navigation.revealRange(item.path, excerpt.from, excerpt.to, event);
    } else {
      this.navigation.openFile(item.path, event, `#page=${excerpt.page}`);
    }
  }

  protected previewFile(item: SearchResultItem, event: MouseEvent): void {
    this.navigation.hover(event, SEARCH_HOVER_SOURCE, this.hoverParent, item.path);
  }
}
