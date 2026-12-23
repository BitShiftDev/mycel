import {
  prepareFuzzySearch,
  sortSearchResults,
  type SearchResult,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from '../modal/modal-frame';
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

export interface TextDialogOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  readonly title: string;
  readonly value?: string;
  readonly placeholder?: string;
  readonly submitLabel: string;
}

/**
 * Fragt eine Zeile Text ab, etwa eine Adresse oder eine Beschriftung. Liefert `null`, wenn der
 * Dialog abgebrochen wird.
 */
export function askForText(options: TextDialogOptions): Promise<string | null> {
  const { document } = options;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      frame.close();
      resolve(value);
    };
    const frame = new ModalFrame({
      document,
      keymap: options.keymap,
      onCloseRequest: () => finish(null),
    });
    const titleEl = document.createElement('div');
    titleEl.className = 'modal-title';
    titleEl.textContent = options.title;
    const form = document.createElement('form');
    form.className = 'modal-content canvas-dialog';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = options.value ?? '';
    input.placeholder = options.placeholder ?? '';
    input.setAttribute('aria-label', options.title);
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'modal-button-container';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = t('common.cancel');
    cancel.addEventListener('click', () => finish(null));
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'mod-cta';
    submit.textContent = options.submitLabel;
    buttonsEl.append(cancel, submit);
    form.append(input, buttonsEl);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      finish(input.value.trim());
    });
    frame.modalEl.append(titleEl, form);
    frame.open();
    input.focus();
    input.select();
  });
}
