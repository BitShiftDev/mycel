import {
  Keymap,
  parseFrontMatterAliases,
  prepareFuzzySearch,
  renderMatches,
  sortSearchResults,
  type SearchResult,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { isModalOpen } from './modal';
import type { TFile } from '../vault/files';
import { SuggestModal } from './suggest-modal';

/** Einstellungen des Schnellwechslers aus `switcher.json`. */
export interface QuickSwitcherOptions {
  readonly showExistingOnly?: boolean;
  readonly showAttachments?: boolean;
  readonly showAllFileTypes?: boolean;
}

/** Trefferstellen eines Vorschlags; `matches` fehlt, solange niemand sucht. */
export interface SuggestionMatch {
  readonly score: number;
  readonly matches: SearchResult['matches'] | null;
}

/** Ein Vorschlag: eine Datei, ihr Alias oder ein Name, zu dem es noch keine Notiz gibt. */
export interface QuickSwitcherSuggestion {
  readonly type: 'file' | 'alias' | 'unresolved';
  readonly file?: TFile;
  readonly alias?: string;
  readonly linktext?: string;
  readonly match: SuggestionMatch;
}

/**
 * Ohne Suche gibt es keine Trefferstellen, auch keine leere Liste: Quick Switcher++ prüft nur, ob
 * `matches` da ist, und greift dann auf die erste zu.
 */
const NO_MATCH: SuggestionMatch = { score: 0, matches: null };

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): der Dialog des Schnellwechslers unter
 * `internalPlugins.plugins.switcher.instance.QuickSwitcherModal`. Quick Switcher++ leitet davon ab
 * und fügt eigene Modi hinzu; Hover Editor und Operon wickeln `open` und `onChooseSuggestion` ein.
 * Mycels eigener Schnellwechsler (Strg+O) ist ein anderer Dialog mit eigener Rangfolge.
 */
export class QuickSwitcherModal extends SuggestModal<QuickSwitcherSuggestion> {
  readonly options: QuickSwitcherOptions;
  shouldShowAlias = true;

  constructor(app: App, options: QuickSwitcherOptions = {}) {
    super(app);
    this.options = options;
    this.emptyStateText = t('switcher.noFile');
    this.setPlaceholder(t('switcher.placeholder'));
    const mac = app.keymap.isMac;
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('common.open') },
      { command: mac ? '⌘↵' : `${t('keys.ctrl')}+↵`, purpose: t('switcher.inNewTab') },
      { command: mac ? '⇧↵' : `${t('keys.shift')}+↵`, purpose: t('switcher.create') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  /** Quick Switcher++ fragt das, bevor es im offenen Dialog den Modus wechselt. */
  get isOpen(): boolean {
    return isModalOpen(this);
  }

  /** `.prompt-instructions` unter der Liste (Hover Editor). */
  get instructionsEl(): HTMLElement | null {
    return this.modalEl.querySelector<HTMLElement>('.prompt-instructions');
  }

  getSuggestions(query: string): QuickSwitcherSuggestion[] {
    const text = query.trim();
    const files = this.app.vault.getFiles().filter((file) => this.#isWanted(file));
    if (text === '') return this.#recent(files);

    const search = prepareFuzzySearch(text);
    const results: QuickSwitcherSuggestion[] = files.flatMap((file) => {
      const found: QuickSwitcherSuggestion[] = [];
      const match = search(file.path);
      if (match) found.push({ type: 'file', file, match });
      for (const alias of this.shouldShowAlias ? this.#aliasesOf(file) : []) {
        const aliasMatch = search(alias);
        if (aliasMatch) found.push({ type: 'alias', alias, file, match: aliasMatch });
      }
      return found;
    });
    // Hier stammen alle Treffer aus der Suche, `matches` ist also immer da.
    sortSearchResults(results as { match: SearchResult }[]);
    if (results.length === 0 && this.options.showExistingOnly !== true) {
      results.push({ type: 'unresolved', linktext: text, match: NO_MATCH });
    }
    return results;
  }

  renderSuggestion(item: QuickSwitcherSuggestion, el: HTMLElement): void {
    const document = el.ownerDocument;
    el.classList.add('mod-complex');
    const contentEl = document.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = document.createElement('div');
    titleEl.className = 'suggestion-title';
    contentEl.append(titleEl);
    el.append(contentEl);
    if (item.type === 'unresolved' || !item.file) {
      titleEl.textContent = t('switcher.createNamed', { name: item.linktext ?? '' });
      return;
    }
    if (item.type === 'alias') {
      renderMatches(titleEl, item.alias ?? '', item.match.matches);
      const noteEl = document.createElement('div');
      noteEl.className = 'suggestion-note';
      noteEl.textContent = item.file.path;
      contentEl.append(noteEl);
      return;
    }
    renderMatches(titleEl, item.file.path.replace(/\.md$/i, ''), item.match.matches);
  }

  onChooseSuggestion(item: QuickSwitcherSuggestion | null, evt: MouseEvent | KeyboardEvent): void {
    const { workspace } = this.app;
    const mode = Keymap.isModEvent(evt);
    const file = item && !evt.shiftKey ? item.file : undefined;
    const name = file ? '' : (item?.linktext ?? this.inputEl.value).trim();
    const opened = file
      ? workspace.getLeaf(mode).openFile(file)
      : name
        ? workspace.openLinkText(name, '', mode)
        : Promise.resolve();
    opened.catch((error: unknown) => console.error('Schnellwechsler:', error));
  }

  /** Ohne Eingabe die zuletzt geöffneten Dateien, danach alle übrigen nach Änderung. */
  #recent(files: readonly TFile[]): QuickSwitcherSuggestion[] {
    const recent = this.app.workspace.getLastOpenFiles();
    const rank = (file: TFile) => {
      const index = recent.indexOf(file.path);
      return index < 0 ? recent.length : index;
    };
    return [...files]
      .sort((a, b) => rank(a) - rank(b) || b.stat.mtime - a.stat.mtime)
      .slice(0, this.limit)
      .map((file) => ({ type: 'file', file, match: NO_MATCH }));
  }

  #isWanted(file: TFile): boolean {
    if (file.extension === 'md' || this.options.showAllFileTypes === true) return true;
    const known = this.app.viewRegistry.isExtensionRegistered(file.extension);
    return known && this.options.showAttachments !== false;
  }

  #aliasesOf(file: TFile): string[] {
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return parseFrontMatterAliases(frontmatter) ?? [];
  }
}
