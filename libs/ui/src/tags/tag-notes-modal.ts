import {
  getAllTags,
  Keymap,
  prepareFuzzySearch,
  PromptModal,
  renderMatches,
  type SearchMatches,
  type VaultFile,
  type Workbench,
} from '@mycel/api-v2';
import type { MetadataCache, Vault } from '@mycel/core';
import { hasTag } from './tag-tree';

export interface TagNotesContext {
  readonly workbench: Workbench;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Öffnet die gewählte Notiz; `mode` wie bei `Workspace.getLeaf`. */
  readonly open: (file: VaultFile, mode: ReturnType<typeof Keymap.isModEvent>) => unknown;
}

interface TagNoteItem {
  readonly file: VaultFile;
  readonly matches: SearchMatches;
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Alle Notizen mit einem Tag oder einem darunter verschachtelten, nach Namen sortiert. */
export function notesWithTag(vault: Vault, metadataCache: MetadataCache, tag: string): VaultFile[] {
  return vault
    .markdownFiles()
    .filter((file) => {
      const cache = metadataCache.getFileCache(file);
      return cache !== null && hasTag(getAllTags(cache) ?? [], tag);
    })
    .sort((a, b) => collator.compare(a.basename, b.basename));
}

/**
 * Notizen mit einem Tag, unscharf nach Pfad filterbar (Bauplan 5, P2: Tags). Überbrückt die Zeit
 * bis zur Volltextsuche, die Tags später als Suchoperator `tag:` kennt.
 */
export class TagNotesModal extends PromptModal<TagNoteItem> {
  constructor(
    private readonly context: TagNotesContext,
    private readonly tag: string,
  ) {
    super(context.workbench);
    this.emptyStateText = `Keine Notiz mit ${tag}.`;
    this.setPlaceholder(`Notizen mit ${tag} filtern …`);
    const mod = context.workbench.keymap.isMac ? '⌘' : 'Strg+';
    this.setInstructions([
      { command: '↑↓', purpose: 'Auswählen' },
      { command: '↵', purpose: 'Öffnen' },
      { command: `${mod}↵`, purpose: 'In neuem Tab' },
      { command: 'Esc', purpose: 'Schließen' },
    ]);
  }

  protected getSuggestions(query: string): TagNoteItem[] {
    const files = notesWithTag(this.context.vault, this.context.metadataCache, this.tag);
    if (query.trim() === '') return files.map((file) => ({ file, matches: [] }));
    const search = prepareFuzzySearch(query);
    return files
      .map((file) => ({ file, result: search(file.path) }))
      .filter((entry) => entry.result !== null)
      .sort((a, b) => (b.result?.score ?? 0) - (a.result?.score ?? 0))
      .map((entry) => ({ file: entry.file, matches: entry.result?.matches ?? [] }));
  }

  protected renderSuggestion(item: TagNoteItem, el: HTMLElement): void {
    const document = el.ownerDocument;
    el.classList.add('mod-complex');
    const contentEl = document.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = document.createElement('div');
    titleEl.className = 'suggestion-title';
    const path = item.file.path;
    const slash = path.lastIndexOf('/');
    const offset = slash + 1;
    renderMatches(titleEl, item.file.basename, item.matches, -offset);
    contentEl.append(titleEl);
    if (slash !== -1) {
      const noteEl = document.createElement('div');
      noteEl.className = 'suggestion-note';
      renderMatches(noteEl, path.slice(0, slash), item.matches);
      contentEl.append(noteEl);
    }
    el.append(contentEl);
  }

  protected onChooseSuggestion(item: TagNoteItem, event: MouseEvent | KeyboardEvent): unknown {
    return this.context.open(item.file, Keymap.isModEvent(event));
  }
}
