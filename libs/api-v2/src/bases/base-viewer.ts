import {
  FILE_PROPERTY_NAMES,
  parseBaseDefinition,
  parsePropertyReference,
  runBaseQuery,
  type BaseDefinition,
  type BaseResult,
  type BaseRow,
  type BaseSort,
  type BaseViewDefinition,
  type BasesEnvironment,
} from '@mycel/core/bases';
import type { VaultFile } from '@mycel/core';
import { parseYaml, updateYamlValue } from '@mycel/markdown';
import { t } from '@mycel/i18n';
import type { HoverParent } from '../hover/hover-links';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { showNotice } from '../notice/notice';
import { cellText, groupKey, namesFile, renderTable } from './base-table';

export interface BaseViewerOptions {
  readonly parentEl: HTMLElement;
  readonly renderer: MarkdownRenderService;
  readonly env: BasesEnvironment;
  /** Datei, in der die Base steht (`this`): die `.base`-Datei oder die einbettende Notiz. */
  readonly thisFile: () => VaultFile | null;
  /** Speichert neuen Quelltext. Ohne ihn bleibt die Base unverändert, etwa in einer Notiz. */
  readonly save?: ((text: string) => Promise<void>) | undefined;
  /** Name der zuerst gezeigten Ansicht; ohne ihn oder ohne Treffer die erste. */
  readonly view?: string | undefined;
  readonly onViewChange?: ((name: string) => void) | undefined;
  readonly hoverParent?: HoverParent | undefined;
}

/** Die einzige Ansichtsart, die Mycel selbst zeichnet. */
const TABLE_VIEW = 'table';
/** Zeilen, die auf einmal gezeichnet werden; mehr auf Knopfdruck. */
const ROW_PAGE = 200;
/** Änderungen im Vault werden gesammelt, etwa während der Index läuft. */
const REFRESH_DELAY_MS = 200;
/** Ruhe nach der letzten Eingabe im Quelltext, bis gespeichert wird. */
const SAVE_DELAY_MS = 800;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Spalten der Ansicht. Eine fremde Ansichtsart, etwa die Aufgabenliste von TaskNotes, steht als
 * Tabelle da: Sie zeigt den Namen der Notiz von sich aus und führt ihn deshalb nicht als Spalte,
 * und sie kennt eigene Felder unter `file.`, die in jeder Zeile einen Fehler ergäben.
 */
function columnsOf(view: BaseViewDefinition): readonly string[] {
  if (view.type === TABLE_VIEW) return view.order;
  const known = view.order.filter((column) => {
    const { type, name } = parsePropertyReference(column);
    return type !== 'file' || FILE_PROPERTY_NAMES.includes(name);
  });
  return known.some(namesFile) ? known : ['file.name', ...known];
}

function readDefinition(text: string): BaseDefinition {
  return parseBaseDefinition(parseYaml(text));
}

/**
 * Oberfläche einer Base (Bauplan 5, P5): Ansichten als sichtbare Reiter, Trefferzahl, Suche in den
 * Ergebnissen, Tabelle und der Quelltext. Reines DOM, weil dieselbe Oberfläche in Notizen,
 * Canvas-Karten und später in Plugin-DOM steht (Bauplan 4.1, Regel 3).
 *
 * Abweichungen vom Vorbild mit Absicht: Ansichten stehen nebeneinander statt in einem Menü, ein
 * Klick auf die Spaltenüberschrift sortiert, und der Quelltext ist ohne anderes Programm
 * erreichbar. Eingebettet ändert Sortieren die Datei nicht: Lesen soll nichts umschreiben.
 */
export class BaseViewer {
  readonly containerEl: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly searchEl: HTMLInputElement;
  private readonly sourceButton: HTMLButtonElement | null;
  private readonly messagesEl: HTMLElement;
  private readonly viewEl: HTMLElement;
  private readonly sourceEl: HTMLTextAreaElement | null;
  private readonly disposers: (() => void)[] = [];

  private text = '';
  private definition: BaseDefinition | null = null;
  private broken: string | null = null;
  private activeName: string | null;
  private result: BaseResult | null = null;
  private query = '';
  private rowLimit = ROW_PAGE;
  private readonly collapsed = new Set<string>();
  /** Nur ohne {@link BaseViewerOptions.save}: Sortierung je Ansicht, solange sie sichtbar ist. */
  private readonly temporarySort = new Map<string, readonly BaseSort[]>();
  private indexing = true;
  private showingSource = false;
  private unsaved = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(private readonly options: BaseViewerOptions) {
    const document = options.parentEl.ownerDocument;
    const create = <K extends keyof HTMLElementTagNameMap>(
      parent: HTMLElement,
      tag: K,
      className: string,
    ) => {
      const el = document.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    };
    this.activeName = options.view ?? null;
    this.containerEl = create(options.parentEl, 'div', 'bases-container');
    const header = create(this.containerEl, 'div', 'bases-header');
    const toolbar = create(header, 'div', 'bases-toolbar');
    this.tabsEl = create(toolbar, 'div', 'bases-views');
    this.tabsEl.setAttribute('role', 'group');
    this.tabsEl.setAttribute('aria-label', t('bases.views'));
    this.countEl = create(toolbar, 'span', 'bases-result-count');
    this.countEl.setAttribute('role', 'status');
    this.searchEl = create(toolbar, 'input', 'bases-search');
    this.searchEl.type = 'search';
    this.searchEl.placeholder = t('bases.searchResults');
    this.searchEl.setAttribute('aria-label', t('bases.searchResults'));
    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value.trim().toLowerCase();
      this.rowLimit = ROW_PAGE;
      this.render();
    });
    this.sourceButton = options.save ? create(toolbar, 'button', 'bases-source-toggle') : null;
    this.messagesEl = create(this.containerEl, 'div', 'bases-messages');
    this.viewEl = create(this.containerEl, 'div', 'bases-view');
    this.sourceEl = options.save ? create(this.containerEl, 'textarea', 'bases-source') : null;
    this.setUpSource();

    this.containerEl.addEventListener('click', (event) => this.handleClick(event));
    const sourcePath = () => options.thisFile()?.path ?? '';
    this.disposers.push(
      options.renderer.watchLinkHover(
        this.viewEl,
        sourcePath,
        options.hoverParent ?? { hoverPopover: null },
      ),
    );
    const { vault, metadataCache } = options.env;
    this.disposers.push(
      metadataCache.on((event) => {
        if (event.type !== 'resolve') this.scheduleRefresh();
      }),
      vault.on(() => this.scheduleRefresh()),
    );
    void metadataCache.whenIdle().then(() => {
      this.indexing = false;
      if (!this.destroyed && this.definition) this.refresh();
    });
  }

  /** Name der gezeigten Ansicht. */
  get viewName(): string | null {
    return this.activeView()?.name ?? this.activeName;
  }

  /** Das zuletzt gezeichnete Ergebnis. */
  get lastResult(): BaseResult | null {
    return this.result;
  }

  /** Übernimmt den Text der Datei; `false`, wenn im Quelltext noch Ungespeichertes steht. */
  setText(text: string): boolean {
    if (this.unsaved) return false;
    if (text === this.text && (this.definition || this.broken)) return true;
    this.take(text);
    if (this.sourceEl && this.sourceEl.value !== text) this.sourceEl.value = text;
    this.refresh();
    return true;
  }

  selectView(name: string): void {
    if (name === this.activeName) return;
    this.activeName = name;
    this.rowLimit = ROW_PAGE;
    this.collapsed.clear();
    this.refresh();
    this.options.onViewChange?.(this.viewName ?? name);
  }

  /** Zeigt statt der Ergebnisse den Quelltext, oder wieder die Ergebnisse. */
  toggleSource(): void {
    if (!this.sourceEl) return;
    this.showingSource = !this.showingSource;
    if (!this.showingSource) void this.flush();
    this.render();
    if (this.showingSource) this.sourceEl.focus();
  }

  /** Rechnet die Abfrage neu und zeichnet. */
  refresh(): void {
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    const view = this.activeView();
    this.result = null;
    if (this.definition && view) {
      const { env } = this.options;
      try {
        this.result = runBaseQuery({
          base: this.definition,
          view: { ...view, order: columnsOf(view), sort: this.sortOf(view) },
          env,
          thisFile: this.options.thisFile(),
          files: env.vault.files(),
        });
        this.broken = null;
      } catch (error) {
        this.broken = messageOf(error);
      }
    }
    this.render();
  }

  /** Ob im Quelltext etwas steht, das noch nicht gespeichert ist. */
  get hasUnsavedChanges(): boolean {
    return this.unsaved;
  }

  /** Speichert sofort, was im Quelltext noch offen ist. */
  async flush(): Promise<void> {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.unsaved) return;
    this.unsaved = false;
    await this.write(this.text);
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    for (const dispose of this.disposers) dispose();
    // Sofort aus dem DOM: Eine entladene Einbettung darf nicht bis zum Speichern stehen bleiben.
    this.containerEl.remove();
    await this.flush();
  }

  private take(text: string): void {
    this.text = text;
    try {
      this.definition = readDefinition(text);
      this.broken = null;
    } catch (error) {
      this.definition = null;
      this.broken = messageOf(error);
    }
  }

  private activeView(): BaseViewDefinition | null {
    const views = this.definition?.views;
    if (!views) return null;
    return views.find((view) => view.name === this.activeName) ?? views[0]!;
  }

  private sortOf(view: BaseViewDefinition): readonly BaseSort[] {
    return this.temporarySort.get(view.name) ?? view.sort;
  }

  private scheduleRefresh(): void {
    if (this.destroyed || this.refreshTimer !== null) return;
    this.refreshTimer = setTimeout(() => this.refresh(), REFRESH_DELAY_MS);
  }

  private setUpSource(): void {
    const { sourceButton, sourceEl } = this;
    if (!sourceButton || !sourceEl) return;
    sourceButton.type = 'button';
    sourceButton.addEventListener('click', () => this.toggleSource());
    sourceEl.spellcheck = false;
    sourceEl.setAttribute('aria-label', t('bases.source'));
    sourceEl.addEventListener('input', () => {
      this.take(sourceEl.value);
      this.unsaved = true;
      if (this.saveTimer !== null) clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
      // Sofort rechnen, damit Fehler beim Tippen sichtbar werden.
      this.scheduleRefresh();
    });
    sourceEl.addEventListener('keydown', (event) => {
      if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      void this.flush();
    });
  }

  private async write(text: string): Promise<void> {
    try {
      await this.options.save?.(text);
    } catch (error) {
      console.error('Die Base ließ sich nicht speichern:', error);
      // Der Stand bleibt als offen vermerkt; der nächste Anlass versucht es erneut.
      this.unsaved = true;
      showNotice(
        this.containerEl.ownerDocument,
        t('bases.saveFailed', { reason: messageOf(error) }),
      );
    }
  }

  private handleClick(event: MouseEvent): void {
    const target = event.target as Element;
    const tab = target.closest<HTMLElement>('.bases-view-tab');
    if (tab) {
      this.selectView(tab.dataset['view']!);
      return;
    }
    const header = target.closest('.bases-table-header');
    if (header) {
      this.cycleSort(header.closest<HTMLElement>('[data-property]')!.dataset['property']!);
      return;
    }
    const group = target.closest<HTMLElement>('.bases-group-toggle');
    if (group) {
      const key = group.dataset['group']!;
      if (!this.collapsed.delete(key)) this.collapsed.add(key);
      this.render();
      return;
    }
    if (target.closest('.bases-more')) {
      this.rowLimit += ROW_PAGE;
      this.render();
      return;
    }
    // Klicks auf Links gehören nur der Base, nicht der umgebenden Notiz.
    if (this.options.renderer.handleClick(event, this.options.thisFile()?.path ?? '')) {
      event.stopPropagation();
    }
  }

  /** Aufsteigend, absteigend, ohne; ersetzt eine vorhandene Sortierung. */
  private cycleSort(property: string): void {
    const view = this.activeView();
    if (!view || !this.definition) return;
    const before = this.sortOf(view);
    const current = before.find((sort) => sort.property === property);
    const next: BaseSort[] =
      current?.direction === 'DESC' ? [] : [{ property, direction: current ? 'DESC' : 'ASC' }];
    if (!this.options.save) {
      this.temporarySort.set(view.name, next);
      this.refresh();
      return;
    }
    const sort = next.length > 0 ? next : undefined;
    const previous = this.text;
    let changed: string;
    try {
      changed = this.definition.implicitView
        ? updateYamlValue(
            previous,
            ['views'],
            [
              {
                type: view.type,
                name: view.name,
                order: [...view.order],
                ...(sort ? { sort } : {}),
              },
            ],
          )
        : updateYamlValue(previous, ['views', this.definition.views.indexOf(view), 'sort'], sort);
    } catch (error) {
      // Etwa YAML-Verweise (`*name`), in die sich nichts schreiben lässt.
      showNotice(
        this.containerEl.ownerDocument,
        t('bases.sortNotWritten', { reason: messageOf(error) }),
      );
      return;
    }
    this.apply(changed);
    if (before.length > 1) {
      showNotice(this.containerEl.ownerDocument, t('bases.sortReplaced'), {
        action: {
          label: t('common.undo'),
          run: () => {
            // Seither Geändertes bleibt stehen.
            if (this.text === changed) this.apply(previous);
          },
        },
      });
    }
  }

  private apply(text: string): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.unsaved = false;
    this.take(text);
    if (this.sourceEl) this.sourceEl.value = text;
    this.refresh();
    void this.write(text);
  }

  private render(): void {
    if (this.destroyed) return;
    this.renderToolbar();
    this.renderMessages();
    this.viewEl.hidden = this.showingSource;
    this.searchEl.hidden = this.showingSource;
    if (this.sourceEl) this.sourceEl.hidden = !this.showingSource;
    this.renderResult();
  }

  private renderToolbar(): void {
    const document = this.containerEl.ownerDocument;
    const active = this.activeView();
    const focused =
      document.activeElement?.closest<HTMLElement>('.bases-view-tab')?.dataset['view'];
    this.tabsEl.replaceChildren(
      ...(this.definition?.views ?? []).map((view) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'bases-view-tab';
        tab.dataset['view'] = view.name;
        tab.textContent = view.name;
        tab.setAttribute('aria-pressed', String(view === active));
        return tab;
      }),
    );
    if (focused !== undefined) {
      [...this.tabsEl.querySelectorAll<HTMLElement>('.bases-view-tab')]
        .find((tab) => tab.dataset['view'] === focused)
        ?.focus();
    }
    if (this.sourceButton) {
      const label = this.showingSource ? t('bases.results') : t('table.source');
      const icon = this.options.renderer.icons?.createElement(
        document,
        this.showingSource ? 'table' : 'code-xml',
      );
      this.sourceButton.replaceChildren(...(icon ? [icon] : []), label);
      this.sourceButton.setAttribute('aria-pressed', String(this.showingSource));
    }
  }

  private renderMessages(): void {
    const document = this.containerEl.ownerDocument;
    const messages: [text: string, kind: string][] = [];
    const view = this.activeView();
    if (this.broken) {
      const hint = this.options.save ? t('bases.fixInSource') : t('bases.fixAtOrigin');
      messages.push([t('bases.broken', { reason: this.broken, hint }), 'mod-error']);
    } else {
      if (this.indexing) messages.push([t('bases.indexing'), 'mod-info']);
      if (view && view.type !== TABLE_VIEW) {
        messages.push([t('bases.unknownView', { type: view.type }), 'mod-info']);
      }
      for (const problem of this.result?.problems ?? []) messages.push([problem, 'mod-warning']);
    }
    this.messagesEl.replaceChildren(
      ...messages.map(([text, kind]) => {
        const el = document.createElement('div');
        el.className = `bases-message ${kind}`;
        if (kind === 'mod-error') el.setAttribute('role', 'alert');
        el.textContent = text;
        return el;
      }),
    );
  }

  private matching(result: BaseResult): readonly BaseRow[] {
    if (this.query === '') return result.rows;
    const context = { env: this.options.env, icons: this.options.renderer.icons };
    return result.rows.filter((row) =>
      result.columns.some((column) =>
        cellText(row, column, context).toLowerCase().includes(this.query),
      ),
    );
  }

  private renderResult(): void {
    const document = this.containerEl.ownerDocument;
    const { result, definition } = this;
    const view = this.activeView();
    if (!result || !definition || !view) {
      this.viewEl.replaceChildren();
      this.countEl.textContent = '';
      return;
    }
    const rows = this.matching(result);
    this.countEl.textContent = countText(rows.length, result, this.query !== '');
    this.viewEl.dataset['viewType'] = view.type;
    const focus = focusedControl(this.viewEl);
    const scroll = this.viewEl.querySelector('.bases-table-container');
    const [top, left] = [scroll?.scrollTop ?? 0, scroll?.scrollLeft ?? 0];

    const context = { env: this.options.env, icons: this.options.renderer.icons };
    const { table, hidden } = renderTable(document, {
      ...context,
      base: definition,
      result,
      rows,
      sort: this.sortOf(view),
      groupBy: view.groupBy,
      limit: this.rowLimit,
      collapsed: this.collapsed,
    });
    const container = document.createElement('div');
    container.className = 'bases-table-container';
    container.append(table);
    const groups = result.groups?.some((group) => !this.collapsed.has(groupKey(group, context)));
    if (rows.length === 0 && !groups) {
      const empty = document.createElement('div');
      empty.className = 'bases-empty';
      empty.textContent = this.query === '' ? t('bases.noFileMatches') : t('bases.noResultMatches');
      container.append(empty);
    }
    if (hidden > 0) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'bases-more';
      more.textContent = t('bases.showMore', { next: Math.min(hidden, ROW_PAGE), hidden });
      container.append(more);
    }
    this.viewEl.replaceChildren(container);
    container.scrollTop = top;
    container.scrollLeft = left;
    if (focus) this.viewEl.querySelector<HTMLElement>(focus)?.focus();
  }
}

/** Selektor für das fokussierte Bedienelement, damit der Fokus das Neuzeichnen übersteht. */
function focusedControl(root: HTMLElement): string | null {
  const active = root.ownerDocument.activeElement;
  if (!active || !root.contains(active)) return null;
  const quote = (value: string) => value.replace(/["\\]/g, '\\$&');
  const header = active.closest('.bases-table-header')?.closest<HTMLElement>('[data-property]');
  if (header) return `th[data-property="${quote(header.dataset['property']!)}"] button`;
  const group = active.closest<HTMLElement>('.bases-group-toggle');
  return group ? `.bases-group-toggle[data-group="${quote(group.dataset['group']!)}"]` : null;
}

function countText(shown: number, result: BaseResult, searching: boolean): string {
  const { rows, total } = result;
  if (searching) return t('bases.filesOf', { shown, count: rows.length });
  if (rows.length < total) return t('bases.filesLimited', { shown: rows.length, count: total });
  return t('bases.files', { count: total });
}
