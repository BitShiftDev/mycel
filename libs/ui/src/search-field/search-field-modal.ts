import { t } from '@mycel/i18n';
import { type Injector } from '@angular/core';
import {
  focusEditor,
  Keymap,
  PromptModal,
  renderMatches,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import {
  parseFrontMatterAliases,
  VaultFolder,
  type MetadataCache,
  type SearchHit,
  type Vault,
} from '@mycel/core';
import { TOGGLE_THEME_COMMAND } from '../appearance/appearance-plugin';
import { renderCommandSuggestion } from '../command-palette/command-palette-plugin';
import { NEW_NOTE_COMMAND } from '../file-explorer/file-explorer-plugin';
import { fileIcon } from '../folder-page/file-icon';
import { OPEN_INBOX_COMMAND } from '../inbox/inbox-plugin';
import { LinkNavigation } from '../links/link-navigation';
import { OPEN_MAP_COMMAND } from '../map/map-ids';
import { PdfSearchStatus } from '../pdf/pdf-search-status';
import { GlobalSearch } from '../search/global-search';
import { VaultSession } from '../session/vault-session';
import { renderSwitcherItem } from '../switcher/render-switcher-item';
import { newNotePath } from '../switcher/switcher-ranking';
import { OPEN_TODAY_PAGE_COMMAND } from '../today/today-plugin';
import { showError } from '../workspace/offer-undo';
import { RecentChoices } from './recent-choices';
import {
  arrangeGroups,
  nameGroups,
  SEARCH_FILTERS,
  textGroups,
  type NameSources,
  type SearchFieldItem,
  type SearchFilter,
  type TextItem,
} from './search-field-items';

/** Kürzere Eingaben stehen in fast jeder Datei. */
const MIN_TEXT_QUERY = 2;
const SUGGESTED_COMMANDS = [
  OPEN_TODAY_PAGE_COMMAND,
  NEW_NOTE_COMMAND,
  OPEN_INBOX_COMMAND,
  OPEN_MAP_COMMAND,
  TOGGLE_THEME_COMMAND,
];

interface Context {
  readonly injector: Injector;
  readonly workbench: Workbench;
  readonly workspace: Workspace;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
}

/** Ein Eintrag samt der Überschrift, unter der er steht. */
interface Entry {
  readonly group: string | null;
  readonly item: SearchFieldItem;
}

class SearchFieldModal extends PromptModal<Entry> {
  private readonly session: VaultSession;
  private readonly recent: RecentChoices;
  private readonly sources: NameSources;
  private readonly chips = new Map<SearchFilter, HTMLElement>();
  private readonly noteEl: HTMLElement;
  /** Treffer im Text zur Eingabe `query`; Namen erscheinen sofort, sie kommen nach. */
  private texts: { readonly query: string; readonly hits: readonly SearchHit[] } | null = null;

  constructor(
    private readonly context: Context,
    private filter: SearchFilter,
  ) {
    super(context.workbench);
    const { workbench, workspace, vault, metadataCache, injector } = context;
    this.session = injector.get(VaultSession);
    this.recent = injector.get(RecentChoices);
    this.limit = 0;
    const active = workspace.getActiveFile();
    this.sources = {
      files: vault.files().map((file) => ({
        path: file.path,
        mtime: file.stat.mtime,
        aliases: parseFrontMatterAliases(metadataCache.getFileCache(file)?.frontmatter) ?? [],
      })),
      folders: vault
        .allEntries()
        .filter((entry) => entry instanceof VaultFolder)
        .map(({ path }) => path),
      commands: workbench.commands.listEnabled(),
      // Die gerade offene Datei ist beim Wechseln das unwahrscheinlichste Ziel.
      recentFiles: this.recent.files.filter((path) => path !== active),
      recentCommands: this.recent.commands,
      suggestedCommands: SUGGESTED_COMMANDS,
    };

    const { modalEl, scope } = this.frame;
    const { document } = workbench;
    modalEl.classList.add('mycel-search-field');
    const chipsEl = document.createElement('div');
    chipsEl.className = 'mycel-search-field-filters';
    chipsEl.setAttribute('role', 'group');
    chipsEl.setAttribute('aria-label', t('searchField.searchIn'));
    for (const [name, label] of SEARCH_FILTERS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = label;
      chip.addEventListener('mousedown', (event) => event.preventDefault());
      chip.addEventListener('click', () => this.setFilter(name));
      this.chips.set(name, chip);
      chipsEl.append(chip);
    }
    this.noteEl = document.createElement('div');
    this.noteEl.className = 'mycel-search-field-note';
    this.noteEl.setAttribute('role', 'status');
    this.prompt.resultContainerEl.before(chipsEl);
    this.prompt.resultContainerEl.after(this.noteEl);
    scope.register([], 'Tab', () => this.moveFilter(1));
    scope.register(['Shift'], 'Tab', () => this.moveFilter(-1));

    const { isMac } = workbench.keymap;
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('common.open') },
      { command: isMac ? '⌘↵' : `${t('keys.ctrl')}+↵`, purpose: t('switcher.inNewTab') },
      { command: isMac ? '⇥' : 'Tab', purpose: t('searchField.narrow') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
    this.inputEl.setAttribute('aria-label', t('navigation.search'));
    this.showFilter();
  }

  protected getSuggestions(input: string): Entry[] {
    const query = input.trim();
    if (this.texts?.query !== query) this.texts = null;
    const searchesText =
      query.length >= MIN_TEXT_QUERY && ['all', 'notes', 'pdfs'].includes(this.filter);
    if (searchesText && !this.texts) void this.searchText(query);
    this.showNote();
    const texts =
      searchesText && this.texts
        ? textGroups(this.texts.hits, this.filter, (path) => this.context.vault.getFile(path))
        : [];
    return arrangeGroups(nameGroups(this.sources, input, this.filter), texts).flatMap(
      ({ title, items }) => items.map((item) => ({ group: title, item })),
    );
  }

  protected override groupOf({ group }: Entry): string | null {
    return group;
  }

  protected renderSuggestion({ item }: Entry, el: HTMLElement): void {
    const { icons, commands, keymap } = this.context.workbench;
    switch (item.kind) {
      case 'file':
        renderSwitcherItem(item.item, el, icons);
        this.addIcon(el, item.item.kind === 'create' ? 'plus' : iconOf(item.item.path));
        return;
      case 'command':
        renderCommandSuggestion(
          item.match,
          el,
          keymap.isMac,
          commands.hotkeysOf(item.match.command.id),
        );
        this.addIcon(el, 'terminal');
        return;
      case 'folder': {
        const start = item.path.lastIndexOf('/') + 1;
        const { titleEl, noteEl } = this.addLines(el, start > 0);
        renderMatches(titleEl, item.path.slice(start), item.match.matches, -start);
        if (noteEl) renderMatches(noteEl, item.path.slice(0, start - 1), item.match.matches);
        this.addIcon(el, 'folder');
        return;
      }
      case 'text': {
        const { titleEl, noteEl } = this.addLines(el, true);
        titleEl.append(
          item.page === null
            ? item.title
            : t('searchField.pdfPage', { title: item.title, page: item.page }),
        );
        if (item.folder !== '') {
          const whereEl = el.ownerDocument.createElement('span');
          whereEl.className = 'mycel-search-field-where';
          whereEl.textContent = item.folder;
          titleEl.append(whereEl);
        }
        renderMatches(
          noteEl!,
          item.text,
          item.matches.map(([from, to]) => [from, to]),
        );
        this.addIcon(el, iconOf(item.path));
        return;
      }
      case 'all-hits':
        this.addLines(el, false).titleEl.append(t('searchField.allHits', { count: item.count }));
        this.addIcon(el, 'search');
    }
  }

  protected async onChooseSuggestion(
    { item }: Entry,
    event: MouseEvent | KeyboardEvent,
  ): Promise<void> {
    const { workbench, workspace, injector } = this.context;
    const mode = Keymap.isModEvent(event);
    try {
      switch (item.kind) {
        case 'file':
          if (item.item.kind === 'create') await this.create(item.item.name, mode);
          // Wie im Quick Switcher: Umschalt legt an, auch wenn etwas Ähnliches gefunden ist.
          else if (event.shiftKey && this.inputEl.value.trim() !== '') {
            await this.create(this.inputEl.value, mode);
          } else focusEditor(await workspace.showFile(item.item.path, mode));
          return;
        case 'folder':
          await workspace.showFolder(item.path, mode);
          return;
        case 'command': {
          const { id } = item.match.command;
          this.recent.addCommand(id);
          workbench.commands.execute(id);
          return;
        }
        case 'text':
          await this.openText(item, event);
          return;
        case 'all-hits':
          await injector.get(GlobalSearch).open(this.inputEl.value.trim());
      }
    } catch (error) {
      showError(workbench.document, t('searchField.openFailed'), error);
    }
  }

  private async openText(item: TextItem, event: MouseEvent | KeyboardEvent): Promise<void> {
    const navigation = this.context.injector.get(LinkNavigation);
    if (item.page === null) {
      await navigation.revealRange(item.path, item.from, item.to, event, { focus: true });
    } else {
      navigation.openFile(item.path, event, `#page=${item.page}`);
    }
  }

  private async create(name: string, mode: ReturnType<typeof Keymap.isModEvent>): Promise<void> {
    const { vault, workspace } = this.context;
    const path = newNotePath(name);
    const file = vault.getFile(path) ?? (await vault.create(path, ''));
    focusEditor(await workspace.showFile(file.path, mode));
  }

  /** Sucht im Worker und zeigt die Treffer, wenn die Eingabe dann noch dieselbe ist. */
  private async searchText(query: string): Promise<void> {
    const search = this.session.search();
    if (!search) return;
    // Eine halb getippte Abfrage wie `"wald` ist kein Fehler, sie findet nur noch nichts.
    const hits = await search.search(query).catch(() => []);
    if (!this.isOpen || this.inputEl.value.trim() !== query || this.texts?.query === query) return;
    const { list } = this.prompt;
    const chosen = list.selectedIndex > 0 ? keyOf(list.selectedValue) : null;
    this.texts = { query, hits };
    await this.prompt.update();
    // Wer schon mit den Pfeiltasten unterwegs war, behält seine Auswahl.
    if (chosen === null) return;
    const index = list.values.findIndex((entry) => keyOf(entry) === chosen);
    if (index >= 0) list.setSelected(index);
  }

  private setFilter(filter: SearchFilter): void {
    this.filter = filter;
    this.showFilter();
    this.inputEl.focus();
    void this.prompt.update();
  }

  private moveFilter(step: 1 | -1): false {
    const index = SEARCH_FILTERS.findIndex(([filter]) => filter === this.filter) + step;
    this.setFilter(SEARCH_FILTERS.at(index % SEARCH_FILTERS.length)![0]);
    return false;
  }

  private showFilter(): void {
    for (const [filter, chip] of this.chips) {
      const isActive = filter === this.filter;
      chip.classList.toggle('is-active', isActive);
      chip.setAttribute('aria-pressed', String(isActive));
    }
    this.setPlaceholder(PLACEHOLDERS[this.filter]);
    this.emptyStateText =
      this.filter === 'commands' ? t('commandPalette.noCommand') : t('searchField.nothingFound');
  }

  /** Solange Notizen oder PDFs noch gelesen werden, können Treffer fehlen; das soll man wissen. */
  private showNote(): void {
    const waiting = this.context.injector.get(PdfSearchStatus).waiting();
    const isText = ['all', 'notes', 'pdfs'].includes(this.filter);
    this.noteEl.textContent = !isText
      ? ''
      : this.session.indexing()
        ? t('searchField.stillReading')
        : waiting > 0 && this.filter !== 'notes'
          ? t('searchField.readingPdfs', { count: waiting })
          : '';
  }

  private addLines(
    el: HTMLElement,
    hasNote: boolean,
  ): { readonly titleEl: HTMLElement; readonly noteEl: HTMLElement | null } {
    const document = el.ownerDocument;
    el.classList.add('mod-complex');
    const contentEl = document.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = document.createElement('div');
    titleEl.className = 'suggestion-title';
    contentEl.append(titleEl);
    let noteEl: HTMLElement | null = null;
    if (hasNote) {
      noteEl = document.createElement('div');
      noteEl.className = 'suggestion-note';
      contentEl.append(noteEl);
    }
    el.append(contentEl);
    return { titleEl, noteEl };
  }

  private addIcon(el: HTMLElement, name: string): void {
    const icon = this.context.workbench.icons.createElement(el.ownerDocument, name);
    if (!icon) return;
    const iconEl = el.ownerDocument.createElement('div');
    iconEl.className = 'suggestion-icon';
    iconEl.append(icon);
    el.prepend(iconEl);
  }
}

const PLACEHOLDERS: Readonly<Record<SearchFilter, string>> = {
  all: t('searchField.placeholderAll'),
  files: t('switcher.placeholder'),
  notes: t('searchField.placeholderNotes'),
  pdfs: t('searchField.placeholderPdfs'),
  folders: t('searchField.placeholderFolders'),
  commands: t('commandPalette.placeholder'),
};

function iconOf(path: string): string {
  return fileIcon(path.slice(path.lastIndexOf('.') + 1).toLowerCase());
}

/** Woran sich ein Eintrag in einer neuen Liste wiedererkennen lässt. */
function keyOf(entry: Entry | undefined): string | null {
  const item = entry?.item;
  switch (item?.kind) {
    case 'file':
      return item.item.kind === 'create' ? 'create' : `file:${item.item.path}`;
    case 'folder':
      return `folder:${item.path}`;
    case 'command':
      return `command:${item.match.command.id}`;
    case 'text':
      return `text:${item.path}:${item.from}`;
    default:
      return item?.kind ?? null;
  }
}

/** `null`, solange kein Vault offen ist. */
export function createSearchFieldModal(
  injector: Injector,
  filter: SearchFilter,
): SearchFieldModal | null {
  const session = injector.get(VaultSession);
  const workbench = session.workbench();
  const workspace = session.workspace();
  const vault = session.vault();
  const metadataCache = session.metadataCache();
  if (!workbench || !workspace || !vault || !metadataCache) return null;
  return new SearchFieldModal({ injector, workbench, workspace, vault, metadataCache }, filter);
}
