import { Keymap, PromptModal, renderMatches, type Workbench, type Workspace } from '@mycel/api-v2';
import { parseFrontMatterAliases, type MetadataCache, type Vault } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';
import {
  newNotePath,
  rankSwitcherItems,
  type SwitcherFile,
  type SwitcherItem,
} from './switcher-ranking';

/** ID wie beim gleichnamigen Core-Plugin. */
export const SWITCHER_COMMAND = 'switcher:open';
/** So viele zuletzt geöffnete Dateien merkt sich der Quick Switcher. */
const RECENT_LIMIT = 50;

interface SwitcherContext {
  readonly workbench: Workbench;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly workspace: Workspace;
  readonly recent: readonly string[];
  readonly report: (error: unknown) => void;
}

class SwitcherModal extends PromptModal<SwitcherItem> {
  constructor(private readonly context: SwitcherContext) {
    super(context.workbench);
    this.emptyStateText = 'Keine Datei gefunden.';
    this.setPlaceholder('Datei suchen oder neu anlegen …');
    const mod = context.workbench.keymap.isMac ? '⌘' : 'Strg+';
    this.setInstructions([
      { command: '↑↓', purpose: 'Auswählen' },
      { command: '↵', purpose: 'Öffnen' },
      { command: `${mod}↵`, purpose: 'In neuem Tab' },
      { command: context.workbench.keymap.isMac ? '⇧↵' : 'Umschalt+↵', purpose: 'Neu anlegen' },
      { command: 'Esc', purpose: 'Schließen' },
    ]);
  }

  protected getSuggestions(query: string): SwitcherItem[] {
    const { vault, metadataCache, recent } = this.context;
    const files: SwitcherFile[] = vault.files().map((file) => ({
      path: file.path,
      mtime: file.stat.mtime,
      aliases: parseFrontMatterAliases(metadataCache.getFileCache(file)?.frontmatter) ?? [],
    }));
    return rankSwitcherItems(files, query, recent);
  }

  protected renderSuggestion(item: SwitcherItem, el: HTMLElement): void {
    const document = el.ownerDocument;
    el.classList.add('mod-complex');
    const contentEl = document.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = document.createElement('div');
    titleEl.className = 'suggestion-title';
    contentEl.append(titleEl);
    el.append(contentEl);

    switch (item.kind) {
      case 'file': {
        const offset = item.folder === '' ? 0 : item.folder.length + 1;
        renderMatches(titleEl, item.title, item.match.matches, -offset);
        if (item.folder !== '') {
          const noteEl = document.createElement('div');
          noteEl.className = 'suggestion-note';
          renderMatches(noteEl, item.folder, item.match.matches);
          contentEl.append(noteEl);
        }
        break;
      }
      case 'alias': {
        el.classList.add('mod-alias');
        renderMatches(titleEl, item.alias, item.match.matches);
        const noteEl = document.createElement('div');
        noteEl.className = 'suggestion-note';
        noteEl.textContent = item.path;
        contentEl.append(noteEl);
        const auxEl = document.createElement('div');
        auxEl.className = 'suggestion-aux';
        const flairEl = document.createElement('span');
        flairEl.className = 'suggestion-flair';
        flairEl.setAttribute('aria-label', 'Alias');
        const icon = this.context.workbench.icons.createElement(document, 'corner-down-right');
        if (icon) flairEl.append(icon);
        auxEl.append(flairEl);
        el.append(auxEl);
        break;
      }
      case 'create':
        el.classList.add('mod-create');
        titleEl.textContent = `„${item.name}“ neu anlegen`;
        break;
    }
  }

  protected async onChooseSuggestion(
    item: SwitcherItem,
    event: MouseEvent | KeyboardEvent,
  ): Promise<void> {
    const mode = Keymap.isModEvent(event);
    if (item.kind === 'create' || event.shiftKey) {
      const name = item.kind === 'create' ? item.name : this.inputEl.value;
      if (name.trim() !== '') await this.createAndOpen(name, mode);
      return;
    }
    // Anhänge ohne Ansicht öffnet das Standardprogramm des Systems.
    await this.context.workspace.openFileOrSystem(item.path, mode);
  }

  private async createAndOpen(name: string, mode: ReturnType<typeof Keymap.isModEvent>) {
    const { vault, workspace, report } = this.context;
    const path = newNotePath(name);
    try {
      const existing = vault.getFile(path);
      const file = existing ?? (await vault.create(path, ''));
      await workspace.openFile(file.path, mode);
    } catch (error) {
      report(error);
    }
  }
}

/**
 * Quick Switcher als internes Plugin (Bauplan 5, P2): Dateien und Aliasse unscharf suchen und
 * öffnen, mit Strg+O (⌘O unter macOS). Strg+Eingabe öffnet in einem neuen Tab,
 * Umschalt+Eingabe legt eine Notiz mit dem eingegebenen Namen an.
 *
 * Die zuletzt geöffneten Dateien merkt er sich, solange der Vault offen ist.
 */
export const switcherPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  /** Hört auf den Workspace, sobald es ihn gibt; gesetzt in `load`, gerufen in `onLayoutReady`. */
  let followWorkspace: ((current: Workspace) => void) | null = null;

  return {
    id: 'switcher',
    load({ workbench, vault, metadataCache, disposables }) {
      workspace = null;
      const recent: string[] = [];
      const report = (error: unknown) => console.error('Quick Switcher:', error);

      const remember = (path: string | null) => {
        if (path === null || recent[0] === path) return;
        const index = recent.indexOf(path);
        if (index >= 0) recent.splice(index, 1);
        recent.unshift(path);
        recent.length = Math.min(recent.length, RECENT_LIMIT);
      };
      disposables.add(
        vault.on((event) => {
          if (event.type === 'rename') {
            const index = recent.indexOf(event.oldPath);
            if (index >= 0) recent[index] = event.entry.path;
          }
        }),
      );

      disposables.add(
        workbench.commands.register({
          id: SWITCHER_COMMAND,
          name: 'Datei öffnen (Quick Switcher)',
          icon: 'search',
          hotkeys: [{ modifiers: ['Mod'], key: 'O' }],
          isEnabled: () => workspace !== null,
          run: () => {
            if (!workspace) return;
            const active = workspace.getActiveFile();
            void new SwitcherModal({
              workbench,
              vault,
              metadataCache,
              workspace,
              // Die gerade offene Datei ist beim Wechseln das unwahrscheinlichste Ziel.
              recent: recent.filter((path) => path !== active),
              report,
            }).open();
          },
        }),
      );
      disposables.add(() => {
        workspace = null;
        followWorkspace = null;
      });

      // Den Workspace gibt es erst mit `onLayoutReady`.
      followWorkspace = (current) => {
        remember(current.getActiveFile());
        disposables.add(
          current.on((event) => {
            if (event.type === 'active-leaf-change' || event.type === 'view-change') {
              remember(current.getActiveFile());
            }
          }),
        );
      };
    },
    onLayoutReady(current) {
      workspace = current;
      followWorkspace?.(current);
      followWorkspace = null;
    },
  };
})();
