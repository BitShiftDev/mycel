import {
  prepareFuzzySearch,
  sortSearchResults,
  VaultFolder,
  type SearchResult,
  type Vault,
  type VaultEntry,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import { PromptModal, type PromptModalHost } from '../suggest/prompt-modal';
import { renderMatches } from '../suggest/render-matches';
import type { FileOperations } from './file-operations';

interface FolderMatch {
  readonly folder: VaultFolder;
  readonly match: SearchResult;
}

/** Anzeigename eines Ordners; der Stamm hat keinen Namen. */
function folderLabel(folder: VaultFolder): string {
  return folder.path === '/' ? t('fileActions.vaultRoot') : folder.path;
}

/**
 * Die Ordner, in die sich alle `entries` verschieben lassen und in denen nicht schon alle
 * liegen; ohne Anfrage nach Pfad, sonst unscharf (Bauplan 9.1, Punkt 6).
 */
export function rankFolders(
  vault: Vault,
  operations: Pick<FileOperations, 'moveProblem'>,
  entries: readonly VaultEntry[],
  query: string,
): FolderMatch[] {
  const folders = [vault.root, ...vault.allEntries()]
    .filter((entry): entry is VaultFolder => entry instanceof VaultFolder)
    .filter(
      (folder) =>
        entries.some((entry) => entry.parent !== folder) &&
        entries.every((entry) => operations.moveProblem(entry, folder) === null),
    );
  if (query.trim() === '') {
    return folders
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((folder) => ({ folder, match: { score: 0, matches: [] } }));
  }
  const search = prepareFuzzySearch(query);
  const results = folders.flatMap((folder) => {
    const match = search(folderLabel(folder));
    return match ? [{ folder, match }] : [];
  });
  sortSearchResults(results);
  return results;
}

/** Wählt den Ordner, in den Einträge verschoben werden; per Tastatur erreichbar wie das Ziehen. */
export class MoveTargetModal extends PromptModal<FolderMatch> {
  constructor(
    host: PromptModalHost,
    private readonly vault: Vault,
    private readonly operations: Pick<FileOperations, 'moveProblem'>,
    private readonly entries: readonly VaultEntry[],
    private readonly move: (folder: VaultFolder) => unknown,
  ) {
    super(host);
    const what =
      entries.length === 1 && entries[0]
        ? t('common.quoted', { name: entries[0].name })
        : t('menu.items', { count: entries.length });
    this.setPlaceholder(t('fileActions.moveTo', { what }));
    this.emptyStateText = t('fileActions.noMatchingFolder');
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('fileActions.move') },
      { command: 'Esc', purpose: t('common.cancel') },
    ]);
  }

  protected getSuggestions(query: string): FolderMatch[] {
    return rankFolders(this.vault, this.operations, this.entries, query);
  }

  protected renderSuggestion(item: FolderMatch, el: HTMLElement): void {
    const titleEl = el.ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, folderLabel(item.folder), item.match.matches);
    el.append(titleEl);
  }

  protected onChooseSuggestion(item: FolderMatch): unknown {
    return this.move(item.folder);
  }
}
