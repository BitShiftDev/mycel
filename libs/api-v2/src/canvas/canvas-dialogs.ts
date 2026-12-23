import {
  prepareFuzzySearch,
  sortSearchResults,
  type SearchResult,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import { PromptModal, type PromptModalHost } from '../suggest/prompt-modal';
import { renderMatches } from '../suggest/render-matches';

interface FileSuggestion {
  readonly file: VaultFile;
  readonly match: SearchResult;
}

/** Auswahl einer Datei für eine Dateikarte; Notizen zuerst, dann zuletzt Geändertes. */
export class CanvasFilePrompt extends PromptModal<FileSuggestion> {
  constructor(
    host: PromptModalHost,
    private readonly vault: Vault,
    /** Das Canvas selbst steht nicht zur Wahl. */
    private readonly exclude: string,
    private readonly onChoose: (file: VaultFile) => void,
  ) {
    super(host);
    this.emptyStateText = t('canvas.noFileFound');
    this.setPlaceholder(t('canvas.chooseFile'));
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('canvas.insertAsCard') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  protected getSuggestions(query: string): FileSuggestion[] {
    const search = prepareFuzzySearch(query);
    const note = (file: VaultFile) => (file.extension === 'md' ? 0 : 1);
    const files = this.vault
      .files()
      .filter((file) => file.path !== this.exclude)
      .sort((a, b) => note(a) - note(b) || b.stat.mtime - a.stat.mtime);
    const found = files.flatMap((file) => {
      const match = search(file.path);
      return match ? [{ file, match }] : [];
    });
    if (query.trim() !== '') sortSearchResults(found);
    return found;
  }

  protected renderSuggestion(item: FileSuggestion, el: HTMLElement): void {
    renderMatches(el, item.file.path, item.match.matches);
  }

  protected onChooseSuggestion(item: FileSuggestion): void {
    this.onChoose(item.file);
  }
}
