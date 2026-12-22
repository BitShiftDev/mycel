import type { VaultFile } from '@mycel/core';
import type { HoverParent, PopoverHandle } from '../hover/hover-links';
import type { Keymap } from '../keymap/keymap';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { CanvasController } from './canvas-controller';

/** View-Typ und Dateiendung wie beim Kern-Plugin, damit `getLeavesOfType('canvas')` greift. */
export const CANVAS_VIEW_TYPE = 'canvas';
export const CANVAS_EXTENSION = 'canvas';

/** Wartezeit nach der letzten Änderung, bis gespeichert wird. */
const SAVE_DELAY_MS = 1000;

export interface CanvasViewOptions {
  readonly renderer: MarkdownRenderService;
  readonly keymap: Keymap;
  /** Millisekunden nach der letzten Änderung bis zum Speichern; Standard 1 s. */
  readonly saveDelay?: number;
}

/**
 * Eine `.canvas`-Datei als Fläche mit Karten und Verbindungen (Bauplan 5, P4: Canvas; Format JSON
 * Canvas). Die View selbst ist nur die Hülle: Oberfläche und Dateizugriff kommen beim ersten
 * Öffnen eines Canvas als eigener Chunk, damit das Startbundle nicht wächst.
 */
export class CanvasView extends BaseView implements HoverParent {
  /** Popover der Seitenvorschau zu einem Link auf einer Karte. */
  hoverPopover: PopoverHandle | null = null;
  private current: CanvasController | null = null;
  private currentFile: VaultFile | null = null;
  private closed = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly options: CanvasViewOptions,
  ) {
    super(leaf);
  }

  get file(): VaultFile | null {
    return this.currentFile;
  }

  /** Oberfläche und Dateizugriff, solange die View offen ist; für Befehle. */
  get controller(): CanvasController | null {
    return this.current;
  }

  getViewType(): string {
    return CANVAS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? 'Canvas';
  }

  protected override getHeaderPath(): string | null {
    return this.currentFile?.path ?? null;
  }

  override getIcon(): string {
    return 'layout-dashboard';
  }

  override getState(): Record<string, unknown> {
    return this.currentFile ? { file: this.currentFile.path } : {};
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const file = typeof path === 'string' ? this.options.renderer.vault.getFile(path) : null;
    if (file !== null && file === this.currentFile) return;
    this.currentFile = file;
    this.updateHeader();
    await this.current?.show(file);
  }

  /** Speichert sofort, was noch offen ist. */
  async flush(): Promise<void> {
    await this.current?.save();
  }

  onDocumentChange(): void {
    this.current?.board.onDocumentChange();
  }

  protected override async onOpen(): Promise<void> {
    const { CanvasController } = await import('./canvas-controller');
    // Während des Nachladens geschlossen: nichts mehr anlegen.
    if (this.closed) return;
    this.current = new CanvasController({
      contentEl: this.contentEl,
      renderer: this.options.renderer,
      keymap: this.options.keymap,
      hoverParent: this,
      saveDelay: this.options.saveDelay ?? SAVE_DELAY_MS,
      onRename: () => {
        this.updateHeader();
        this.current?.board.render();
      },
      onDelete: () => {
        this.currentFile = null;
        this.leaf.detach();
      },
    });
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.hoverPopover?.hide();
    const controller = this.current;
    this.current = null;
    await controller?.close();
  }
}
