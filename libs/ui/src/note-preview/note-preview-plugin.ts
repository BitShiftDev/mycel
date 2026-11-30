import { BaseView, toDisposable, type WorkspaceLeaf } from '@mycel/api-v2';
import type { Vault, VaultEvent, VaultFile } from '@mycel/core';
import type { CorePlugin } from '../session/core-plugin';

/** View-Typ für Markdown-Dateien, wie ihn Plugins mit `getLeavesOfType('markdown')` suchen. */
export const MARKDOWN_VIEW_TYPE = 'markdown';

/**
 * Übergangsansicht für Notizen: zeigt den Text unverändert und schreibgeschützt an und folgt
 * Änderungen, Umbenennen und Löschen. Wird durch den Editor mit CodeMirror 6 ersetzt
 * (Bauplan 5, P1: „Editor mit Live Preview“), der denselben View-Typ übernimmt.
 */
class NotePreviewView extends BaseView {
  private file: VaultFile | null = null;
  private readonly textEl: HTMLElement;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly vault: Vault,
  ) {
    super(leaf);
    this.textEl = this.contentEl.ownerDocument.createElement('pre');
    this.textEl.className = 'mycel-note-preview';
    this.contentEl.append(this.textEl);
    this.disposables.add(toDisposable(vault.on((event) => this.followVault(event))));
  }

  getViewType(): string {
    return MARKDOWN_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.file?.basename ?? 'Keine Datei';
  }

  override getIcon(): string {
    return 'file-text';
  }

  override getState(): Record<string, unknown> {
    return this.file ? { file: this.file.path } : {};
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    this.file = typeof path === 'string' ? this.vault.getFile(path) : null;
    this.updateHeader();
    await this.render();
  }

  private followVault(event: VaultEvent): void {
    if (event.entry !== this.file) return;
    if (event.type === 'delete') {
      this.file = null;
      this.textEl.textContent = 'Die Datei wurde gelöscht.';
    } else if (event.type === 'modify') {
      void this.render();
    }
    // Nach `rename` stimmt der Pfad schon, weil das Dateiobjekt dasselbe bleibt.
    this.updateHeader();
  }

  private async render(): Promise<void> {
    const file = this.file;
    if (!file) {
      this.textEl.textContent = 'Die Datei gibt es nicht (mehr).';
      return;
    }
    const text = await this.vault.cachedRead(file);
    if (this.file === file) this.textEl.textContent = text;
  }
}

/** Öffnet `.md`-Dateien, bis der Editor da ist. */
export const notePreviewPlugin: CorePlugin = {
  id: 'note-preview',
  load({ workbench, vault, disposables }) {
    disposables.add(
      workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new NotePreviewView(leaf, vault)),
    );
    disposables.add(workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE));
  },
};
