import { VaultFile, type MergeResult, type VaultEvent } from '@mycel/core';
import {
  CanvasHistory,
  EMPTY_CANVAS,
  mergeCanvas,
  parseCanvas,
  renameCanvasFiles,
  serializeCanvas,
  type CanvasDocument,
} from '@mycel/core/canvas';
import type { HoverParent } from '../hover/hover-links';
import type { Keymap } from '../keymap/keymap';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { showNotice } from '../notice/notice';
import { CanvasBoard, errorText } from './canvas-board';

export interface CanvasControllerOptions {
  readonly contentEl: HTMLElement;
  readonly renderer: MarkdownRenderService;
  readonly keymap: Keymap;
  readonly hoverParent: HoverParent;
  /** Millisekunden nach der letzten Änderung bis zum Speichern. */
  readonly saveDelay: number;
  /** Die Datei wurde umbenannt; Titel und Tab nachziehen. */
  onRename(): void;
  /** Die Datei wurde gelöscht. */
  onDelete(): void;
}

/**
 * Verbindet ein Canvas mit seiner Datei: lesen, speichern, Änderungen von außen übernehmen
 * (Bauplan 1, Grundsatz 1). Haben beide Seiten etwas geändert, führt das Speichern sie Karte für
 * Karte zusammen; was sich widerspricht, bleibt als Konfliktkopie erhalten. Eine Datei, die sich
 * nicht lesen lässt, wird nie ohne Kopie überschrieben.
 */
export class CanvasController {
  readonly board: CanvasBoard;
  private readonly history = new CanvasHistory(EMPTY_CANVAS);
  private file: VaultFile | null = null;
  /** Der Stand, der nach bestem Wissen auf der Festplatte steht. */
  private saved: CanvasDocument = EMPTY_CANVAS;
  private diskText = '';
  private broken = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private writesInFlight = 0;
  /** Speichern und Neuladen laufen nacheinander, wie im Editor. */
  private diskQueue: Promise<unknown> = Promise.resolve();
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly options: CanvasControllerOptions) {
    this.board = new CanvasBoard({
      parentEl: options.contentEl,
      renderer: options.renderer,
      keymap: options.keymap,
      history: this.history,
      hoverParent: options.hoverParent,
      sourcePath: () => this.file?.path ?? '',
      onChange: () => this.scheduleSave(),
      onSave: () => void this.save(),
    });
    const { vault, metadataCache } = options.renderer;
    this.unsubscribe = [
      vault.on((event) => this.followVault(event)),
      metadataCache.on((event) => {
        // Abschnitte einer Notiz stimmen erst, wenn der Index sie neu gelesen hat.
        if (event.type === 'changed') this.board.fileChanged(event.file.path);
        if (event.type === 'resolved') this.board.refreshLinks();
      }),
    ];
  }

  /** Zeigt eine Datei; die vorige wird zuvor gespeichert. */
  async show(file: VaultFile | null): Promise<void> {
    await this.save();
    await this.enqueue(() => this.open(file));
  }

  private async open(file: VaultFile | null): Promise<void> {
    this.file = file;
    const text = file ? await this.options.renderer.vault.read(file) : '';
    if (this.file !== file) return;
    this.take(text);
    if (!file) this.board.showError('Keine Canvas-Datei geöffnet.');
  }

  /** Speichert sofort, falls sich etwas geändert hat. */
  save(): Promise<void> {
    this.cancelScheduledSave();
    return this.enqueue(() => this.writeChanges());
  }

  private hasUnsavedChanges(): boolean {
    return this.file !== null && !this.broken && this.history.document !== this.saved;
  }

  private async writeChanges(): Promise<void> {
    const file = this.file;
    if (!file || !this.hasUnsavedChanges()) return;
    let written = this.saved;
    this.writesInFlight++;
    try {
      this.diskText = await this.options.renderer.vault.reconcile(file, (disk) => {
        const merged = this.mergeWith(disk);
        written = this.history.document;
        return merged;
      });
      this.saved = written;
    } catch (error) {
      // `saved` bleibt, wie es war: Der nächste Anlass versucht es erneut.
      console.error(`Speichern von „${file.path}“ fehlgeschlagen:`, error);
      showNotice(
        this.options.contentEl.ownerDocument,
        `„${file.name}“ ließ sich nicht speichern: ${errorText(error)} ` +
          'Strg+S versucht es erneut.',
      );
    } finally {
      this.writesInFlight--;
    }
  }

  /** Nimmt fremde Änderungen ins offene Canvas auf und liefert, was in die Datei gehört. */
  private mergeWith(disk: string | null): MergeResult {
    if (disk === null || disk === this.diskText) {
      return { text: serializeCanvas(this.history.document), conflict: false };
    }
    let theirs: CanvasDocument;
    try {
      theirs = parseCanvas(disk);
    } catch {
      return { text: serializeCanvas(this.history.document), conflict: true };
    }
    const base = this.saved;
    const { conflict } = mergeCanvas(base, this.history.document, theirs);
    // Auch ältere Stände bekommen die fremden Änderungen, sonst nähme Rückgängig sie zurück.
    this.board.rewrite((canvas) => mergeCanvas(base, canvas, theirs).canvas);
    return { text: serializeCanvas(this.history.document), conflict };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.diskQueue.then(task);
    this.diskQueue = result.catch(() => undefined);
    return result;
  }

  async close(): Promise<void> {
    this.board.endEdit(false);
    try {
      await this.save();
    } finally {
      for (const stop of this.unsubscribe) stop();
      this.board.dispose();
    }
  }

  /** Übernimmt den Text der Datei als neuen Ausgangsstand. */
  private take(text: string, keepView = false): void {
    this.diskText = text;
    try {
      const canvas = parseCanvas(text);
      this.broken = false;
      this.history.reset(canvas);
      this.saved = canvas;
      this.board.load(keepView);
    } catch (error) {
      this.broken = true;
      this.history.reset(EMPTY_CANVAS);
      this.saved = EMPTY_CANVAS;
      this.board.showError(
        `Dieses Canvas lässt sich nicht lesen und bleibt unverändert. ${errorText(error)}`,
      );
    }
  }

  private scheduleSave(): void {
    this.cancelScheduledSave();
    this.saveTimer = setTimeout(() => void this.save(), this.options.saveDelay);
  }

  private cancelScheduledSave(): void {
    if (this.saveTimer === null) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private followVault(event: VaultEvent): void {
    const entry = event.entry;
    if (!(entry instanceof VaultFile)) return;
    if (entry === this.file) {
      this.followOwnFile(event);
      return;
    }
    if (event.type === 'rename') {
      const before = this.history.document;
      const renames = new Map([[event.oldPath, entry.path]]);
      this.history.rewrite((canvas) => renameCanvasFiles(canvas, renames));
      if (this.history.document !== before) {
        this.board.render();
        this.scheduleSave();
      }
      return;
    }
    this.board.fileChanged(entry.path);
  }

  private followOwnFile(event: VaultEvent): void {
    switch (event.type) {
      case 'delete':
        if (event.isExternal && this.hasUnsavedChanges()) {
          // Woanders gelöscht, hier gerade geändert: Das Speichern legt die Datei wieder an.
          void this.save();
          return;
        }
        this.cancelScheduledSave();
        this.file = null;
        this.options.onDelete();
        return;
      case 'rename':
        this.options.onRename();
        return;
      case 'modify':
        if (this.writesInFlight === 0)
          void this.enqueue(() => this.reload()).catch((error) => this.board.report(error));
        return;
      case 'create':
        return;
    }
  }

  private async reload(): Promise<void> {
    const file = this.file;
    if (!file) return;
    const text = await this.options.renderer.vault.read(file);
    if (this.file !== file || text === this.diskText) return;
    if (this.history.document !== this.saved) {
      // Das nächste Speichern führt beide Fassungen zusammen.
      if (this.saveTimer === null) this.scheduleSave();
      return;
    }
    this.take(text, !this.broken);
  }
}
