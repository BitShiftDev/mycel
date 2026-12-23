import { t } from '@mycel/i18n';
import { focusEditor, Keymap, PromptModal, type Workbench, type Workspace } from '@mycel/api-v2';
import { parseFrontMatterAliases, type MetadataCache, type Vault } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';
import { RecentChoices } from '../search-field/recent-choices';
import { SearchField } from '../search-field/search-field';
import { renderSwitcherItem } from './render-switcher-item';
import {
  newNotePath,
  rankSwitcherItems,
  type SwitcherFile,
  type SwitcherItem,
} from './switcher-ranking';

/** ID wie beim gleichnamigen Core-Plugin. */
export const SWITCHER_COMMAND = 'switcher:open';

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
    this.emptyStateText = t('switcher.noFile');
    this.setPlaceholder(t('switcher.placeholder'));
    const mod = context.workbench.keymap.isMac ? '⌘' : `${t('keys.ctrl')}+`;
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('common.open') },
      { command: `${mod}↵`, purpose: t('switcher.inNewTab') },
      {
        command: context.workbench.keymap.isMac ? '⇧↵' : `${t('keys.shift')}+↵`,
        purpose: t('switcher.create'),
      },
      { command: 'Esc', purpose: t('common.close') },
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
    renderSwitcherItem(item, el, this.context.workbench.icons);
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
    focusEditor(await this.context.workspace.showFile(item.path, mode));
  }

  private async createAndOpen(name: string, mode: ReturnType<typeof Keymap.isModEvent>) {
    const { vault, workspace, report } = this.context;
    const path = newNotePath(name);
    try {
      const existing = vault.getFile(path);
      const file = existing ?? (await vault.create(path, ''));
      focusEditor(await workspace.showFile(file.path, mode));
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
 * Die zuletzt geöffneten Dateien merkt er sich, solange der Vault offen ist. In der neuen
 * Oberfläche öffnet derselbe Befehl das gemeinsame Suchfeld.
 */
export const switcherPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  /** Hört auf den Workspace, sobald es ihn gibt; gesetzt in `load`, gerufen in `onLayoutReady`. */
  let followWorkspace: ((current: Workspace) => void) | null = null;

  return {
    id: 'switcher',
    load({ workbench, vault, metadataCache, injector, disposables }) {
      workspace = null;
      const recent = injector.get(RecentChoices);
      recent.clear();
      const report = (error: unknown) => console.error('Quick Switcher:', error);

      const remember = (path: string | null) => {
        if (path !== null) recent.addFile(path);
      };
      disposables.add(
        vault.on((event) => {
          if (event.type === 'rename') recent.renameFile(event.oldPath, event.entry.path);
        }),
      );

      disposables.add(
        workbench.commands.register({
          id: SWITCHER_COMMAND,
          name: t('commands.quickSwitcher'),
          icon: 'search',
          hotkeys: [{ modifiers: ['Mod'], key: 'O' }],
          isEnabled: () => workspace !== null,
          run: () => {
            if (!workspace) return;
            // In der neuen Oberfläche ist es das gemeinsame Suchfeld, auf Dateien eingestellt.
            if (workbench.appearance.usesNewDesign) {
              injector.get(SearchField).open('files');
              return;
            }
            const active = workspace.getActiveFile();
            void new SwitcherModal({
              workbench,
              vault,
              metadataCache,
              workspace,
              // Die gerade offene Datei ist beim Wechseln das unwahrscheinlichste Ziel.
              recent: recent.files.filter((path) => path !== active),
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
