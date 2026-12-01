import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { Annotation, EditorState, Transaction, type Extension } from '@codemirror/state';
import { drawSelection, dropCursor, EditorView, keymap } from '@codemirror/view';
import type { Vault, VaultEvent, VaultFile } from '@mycel/core';
import { livePreview, mycelMarkdownLanguage, mycelSyntaxHighlighting } from '@mycel/markdown';
import { toDisposable } from '../lifecycle/disposable';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';

/** View-Typ für Markdown-Dateien, wie ihn Plugins mit `getLeavesOfType('markdown')` suchen. */
export const MARKDOWN_VIEW_TYPE = 'markdown';

/** Wartezeit nach der letzten Eingabe, bis gespeichert wird. */
export const DEFAULT_SAVE_DELAY_MS = 2000;

export interface MarkdownViewOptions {
  /** Millisekunden nach der letzten Eingabe bis zum Speichern; Standard 2 s. */
  readonly saveDelay?: number;
  /** Fehler beim Speichern; Standard ist `console.error`. */
  readonly onSaveError?: (error: unknown, file: VaultFile) => void;
}

/** Kennzeichnet Änderungen, die von der Festplatte kommen und nicht gespeichert werden müssen. */
const fromDisk = Annotation.define<boolean>();

/**
 * Editor für Markdown-Dateien mit CodeMirror 6 und Live Preview (Bauplan 5, P1).
 *
 * Dateien sind die Wahrheit (Bauplan 1, Grundsatz 1): Die View speichert kurz nach der letzten
 * Eingabe und übernimmt Änderungen von der Festplatte, solange im Editor nichts Ungespeichertes
 * steht. Hat der Editor ungespeicherte Änderungen, gewinnt er beim nächsten Speichern; einen
 * Drei-Wege-Abgleich gibt es noch nicht.
 *
 * Das DOM folgt der Struktur, die Plugins und Themes erwarten: `.markdown-source-view` mit
 * `.cm-editor` darin (Bauplan 6.3). Die Kompatibilitätsschicht bildet `MarkdownView` und
 * `editor.cm` darauf ab.
 */
export class MarkdownView extends BaseView {
  readonly editorView: EditorView;
  private currentFile: VaultFile | null = null;
  /** Text, der nach bestem Wissen auf der Festplatte steht. */
  private savedText = '';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Eigene Schreibvorgänge, die gerade laufen; deren `modify` ist kein Fremdzugriff. */
  private writesInFlight = 0;
  private readonly saveDelay: number;
  private readonly onSaveError: (error: unknown, file: VaultFile) => void;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly vault: Vault,
    options: MarkdownViewOptions = {},
  ) {
    super(leaf);
    this.saveDelay = options.saveDelay ?? DEFAULT_SAVE_DELAY_MS;
    this.onSaveError =
      options.onSaveError ??
      ((error, file) => console.error(`Speichern von „${file.path}“ fehlgeschlagen:`, error));

    const document = this.contentEl.ownerDocument;
    const sourceEl = document.createElement('div');
    sourceEl.className = 'markdown-source-view mod-cm6 is-live-preview';
    this.contentEl.append(sourceEl);
    this.editorView = new EditorView({
      state: this.createState(''),
      parent: sourceEl,
      root: document,
    });
    this.disposables.add(toDisposable(vault.on((event) => this.followVault(event))));
  }

  /** Die geöffnete Datei; `null`, wenn es sie nicht (mehr) gibt. */
  get file(): VaultFile | null {
    return this.currentFile;
  }

  getViewType(): string {
    return MARKDOWN_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? 'Keine Datei';
  }

  override getIcon(): string {
    return 'file-text';
  }

  override getState(): Record<string, unknown> {
    return this.currentFile ? { file: this.currentFile.path } : {};
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const file = typeof path === 'string' ? this.vault.getFile(path) : null;
    if (file !== null && file === this.currentFile) return;
    await this.save();
    this.currentFile = file;
    this.updateHeader();
    await this.load(file);
  }

  /** Der Editor merkt sich sein Dokument für Auswahl und Fokus; im Popout braucht er das neue. */
  onDocumentChange(document: Document): void {
    this.editorView.setRoot(document);
  }

  /** Aktueller Text im Editor. */
  getViewData(): string {
    return this.editorView.state.doc.toString();
  }

  /** Speichert sofort, falls der Editor etwas Ungespeichertes enthält. */
  async save(): Promise<void> {
    this.cancelScheduledSave();
    const file = this.currentFile;
    const text = this.getViewData();
    if (!file || text === this.savedText) return;
    const previous = this.savedText;
    this.savedText = text;
    this.writesInFlight++;
    try {
      await this.vault.modify(file, text);
    } catch (error) {
      // Beim nächsten Anlass erneut versuchen, statt den Text als gespeichert zu führen.
      if (this.savedText === text) this.savedText = previous;
      this.onSaveError(error, file);
    } finally {
      this.writesInFlight--;
    }
  }

  protected override async onClose(): Promise<void> {
    try {
      await this.save();
    } finally {
      this.editorView.destroy();
    }
  }

  private createState(text: string): EditorState {
    return EditorState.create({ doc: text, extensions: this.extensions() });
  }

  private extensions(): Extension[] {
    return [
      history(),
      drawSelection(),
      dropCursor(),
      EditorView.lineWrapping,
      keymap.of([
        { key: 'Mod-s', run: () => (void this.save(), true), preventDefault: true },
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        indentWithTab,
      ]),
      mycelMarkdownLanguage(),
      mycelSyntaxHighlighting(),
      livePreview(),
      // Ohne Datei gibt es nichts zu speichern, also auch nichts zu bearbeiten.
      EditorView.editable.of(this.currentFile !== null),
      EditorView.updateListener.of((update) => {
        const local = update.transactions.some(
          (transaction) => transaction.docChanged && !transaction.annotation(fromDisk),
        );
        if (local) this.scheduleSave();
      }),
    ];
  }

  private async load(file: VaultFile | null): Promise<void> {
    const text = file ? await this.vault.read(file) : '';
    if (this.currentFile !== file) return;
    this.savedText = text;
    // Neuer Zustand je Datei, damit Rückgängig nicht in die vorige Datei springt.
    this.editorView.setState(this.createState(text));
  }

  private scheduleSave(): void {
    this.cancelScheduledSave();
    this.saveTimer = setTimeout(() => void this.save(), this.saveDelay);
  }

  private cancelScheduledSave(): void {
    if (this.saveTimer === null) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private followVault(event: VaultEvent): void {
    if (event.entry !== this.currentFile) return;
    switch (event.type) {
      case 'delete':
        this.cancelScheduledSave();
        this.currentFile = null;
        this.leaf.detach();
        return;
      case 'rename':
        // Das Dateiobjekt bleibt dasselbe, nur Pfad und Titel ändern sich.
        this.updateHeader();
        return;
      case 'modify':
        if (this.writesInFlight === 0) void this.reloadFromDisk(event.entry);
        return;
      case 'create':
        return;
    }
  }

  private async reloadFromDisk(file: VaultFile): Promise<void> {
    const text = await this.vault.read(file);
    if (this.currentFile !== file || text === this.savedText) return;
    const current = this.getViewData();
    if (current !== this.savedText) return; // Ungespeichertes im Editor gewinnt.
    this.savedText = text;
    this.replaceDocument(current, text);
  }

  /** Ersetzt nur den geänderten Mittelteil, damit Cursor und Scrollposition bleiben. */
  private replaceDocument(current: string, next: string): void {
    let start = 0;
    const max = Math.min(current.length, next.length);
    while (start < max && current.charCodeAt(start) === next.charCodeAt(start)) start++;
    let end = 0;
    while (
      end < max - start &&
      current.charCodeAt(current.length - 1 - end) === next.charCodeAt(next.length - 1 - end)
    ) {
      end++;
    }
    this.editorView.dispatch({
      changes: {
        from: start,
        to: current.length - end,
        insert: next.slice(start, next.length - end),
      },
      annotations: [fromDisk.of(true), Transaction.addToHistory.of(false)],
    });
  }
}
