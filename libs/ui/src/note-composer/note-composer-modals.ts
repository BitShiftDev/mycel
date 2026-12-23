import {
  extractedNotePath,
  noteNameProblem,
  prepareFuzzySearch,
  PromptModal,
  renderMatches,
  sortSearchResults,
  type ExtractTarget,
  type SearchResult,
  type Vault,
  type VaultFile,
  type Workbench,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';

export interface NoteMatch {
  readonly file: VaultFile;
  readonly match: SearchResult;
}

/** Andere Notizen zur Auswahl: ohne Anfrage die zuletzt geänderten, sonst unscharf nach Pfad. */
export function rankNotes(vault: Vault, source: VaultFile, query: string): NoteMatch[] {
  const files = vault.markdownFiles().filter((file) => file !== source);
  if (query.trim() === '') {
    return files
      .sort((a, b) => b.stat.mtime - a.stat.mtime || a.path.localeCompare(b.path))
      .map((file) => ({ file, match: { score: 0, matches: [] } }));
  }
  const search = prepareFuzzySearch(query);
  const results = files.flatMap((file) => {
    const match = search(file.path.slice(0, -'.md'.length));
    return match ? [{ file, match }] : [];
  });
  sortSearchResults(results);
  return results;
}

function renderNote(item: NoteMatch, el: HTMLElement): void {
  const titleEl = el.ownerDocument.createElement('div');
  titleEl.className = 'suggestion-title';
  renderMatches(titleEl, item.file.path.slice(0, -'.md'.length), item.match.matches);
  el.append(titleEl);
}

/** Wählt die Notiz, mit der zusammengeführt wird; Umschalt stellt den Text voran. */
export class MergeTargetModal extends PromptModal<NoteMatch> {
  constructor(
    workbench: Workbench,
    private readonly vault: Vault,
    private readonly source: VaultFile,
    private readonly merge: (target: VaultFile, prepend: boolean) => unknown,
  ) {
    super(workbench);
    this.setPlaceholder(t('noteComposer.mergeNamedWith', { name: source.basename }));
    this.emptyStateText = t('noteComposer.noOtherNote');
    const shift = workbench.keymap.isMac ? '⇧↵' : `${t('keys.shift')}+↵`;
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('noteComposer.append') },
      { command: shift, purpose: t('noteComposer.prepend') },
      { command: 'Esc', purpose: t('common.cancel') },
    ]);
  }

  protected getSuggestions(query: string): NoteMatch[] {
    return rankNotes(this.vault, this.source, query);
  }

  protected renderSuggestion(item: NoteMatch, el: HTMLElement): void {
    renderNote(item, el);
  }

  protected onChooseSuggestion(item: NoteMatch, event: MouseEvent | KeyboardEvent): unknown {
    return this.merge(item.file, event.shiftKey);
  }
}

export type ExtractItem =
  { readonly kind: 'create'; readonly name: string } | ({ readonly kind: 'append' } & NoteMatch);

/** Vorschläge beim Auslagern: zuerst die neue Notiz unter dem Namen, dann vorhandene. */
export function extractItems(vault: Vault, source: VaultFile, query: string): ExtractItem[] {
  const existing: ExtractItem[] = rankNotes(vault, source, query).map((item) => ({
    kind: 'append',
    ...item,
  }));
  const name = query.trim();
  if (name === '' || noteNameProblem(name.replace(/\.md$/i, ''))) return existing;
  if (vault.getEntry(extractedNotePath(name, source))) return existing;
  return [{ kind: 'create', name }, ...existing];
}

/** Fragt, wohin die Auswahl soll: in eine neue Notiz oder ans Ende einer vorhandenen. */
export class ExtractModal extends PromptModal<ExtractItem> {
  constructor(
    workbench: Workbench,
    private readonly vault: Vault,
    private readonly source: VaultFile,
    private readonly suggestedName: string,
    private readonly extract: (target: ExtractTarget) => unknown,
  ) {
    super(workbench);
    this.setPlaceholder(t('noteComposer.extractPlaceholder'));
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('noteComposer.extractAction') },
      { command: 'Esc', purpose: t('common.cancel') },
    ]);
  }

  override open(): Promise<void> {
    this.inputEl.value = this.suggestedName;
    const opened = super.open();
    // Markiert, damit Tippen den Vorschlag ersetzt.
    this.inputEl.select();
    return opened;
  }

  protected getSuggestions(query: string): ExtractItem[] {
    this.emptyStateText =
      noteNameProblem(query.trim().replace(/\.md$/i, '')) ?? t('noteComposer.noNote');
    return extractItems(this.vault, this.source, query);
  }

  protected renderSuggestion(item: ExtractItem, el: HTMLElement): void {
    if (item.kind === 'append') {
      renderNote(item, el);
      const auxEl = el.ownerDocument.createElement('div');
      auxEl.className = 'suggestion-aux';
      auxEl.textContent = t('noteComposer.appendHint');
      el.append(auxEl);
      return;
    }
    el.classList.add('mod-create');
    const titleEl = el.ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    titleEl.textContent = t('noteComposer.createNamed', { name: item.name });
    el.append(titleEl);
  }

  protected onChooseSuggestion(item: ExtractItem): unknown {
    return this.extract(item.kind === 'create' ? { name: item.name } : { file: item.file });
  }
}
