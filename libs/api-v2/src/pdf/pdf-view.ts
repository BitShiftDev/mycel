import { VaultFile, type MetadataCache, type Vault, type VaultEvent } from '@mycel/core';
import { t } from '@mycel/i18n';
import type { ExternalLibraries } from '../libraries/external-libraries';
import type { IconRegistry } from '../icons/icon-registry';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { parseZoom, type PdfZoom } from './pdf-layout';
import { pdfPageLink, parsePdfSubpath } from './pdf-subpath';
import type { PdfViewer } from './pdf-viewer';

/** View-Typ und Dateiendung, unter denen Plugins die PDF-Ansicht kennen. */
export const PDF_VIEW_TYPE = 'pdf';
export const PDF_EXTENSION = 'pdf';

export interface PdfViewOptions {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly libraries: ExternalLibraries;
  readonly icons?: IconRegistry | undefined;
}

/**
 * Eine `.pdf`-Datei zum Lesen (Bauplan 5, P4: PDF). Die View ist die Hülle; Oberfläche und
 * PDF.js kommen beim ersten Öffnen eines PDF, damit das Startbundle nicht wächst. Seite und Zoom
 * stehen im Zustand des Tabs, das Dokument öffnet also wieder dort, wo man war.
 */
export class PdfView extends BaseView {
  private current: PdfViewer | null = null;
  private currentFile: VaultFile | null = null;
  private createViewer: ((page?: number, zoom?: PdfZoom) => PdfViewer) | null = null;
  private closed = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly options: PdfViewOptions,
  ) {
    super(leaf);
  }

  get file(): VaultFile | null {
    return this.currentFile;
  }

  /** Das angezeigte Dokument, für Befehle. */
  get viewer(): PdfViewer | null {
    return this.current;
  }

  getViewType(): string {
    return PDF_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? 'PDF';
  }

  protected override getHeaderPath(): string | null {
    return this.currentFile?.path ?? null;
  }

  override getIcon(): string {
    return 'file-pdf';
  }

  override getState(): Record<string, unknown> {
    if (!this.currentFile) return {};
    const viewer = this.current;
    return {
      file: this.currentFile.path,
      ...(viewer ? { page: viewer.page, zoom: viewer.zoom } : {}),
    };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const file = typeof path === 'string' ? this.options.vault.getFile(path) : null;
    const page = typeof state['page'] === 'number' ? state['page'] : undefined;
    const zoom = parseZoom(state['zoom']) ?? undefined;
    if (file !== null && file === this.currentFile) {
      if (zoom !== undefined && zoom !== this.current?.zoom) this.current?.setZoom(zoom);
      if (page !== undefined && page !== this.current?.page) this.current?.goToPage(page);
      return;
    }
    this.clear();
    this.currentFile = file;
    this.updateHeader();
    if (!file) {
      this.showEmpty(typeof path === 'string' ? t('common.missing', { name: path }) : null);
      return;
    }
    this.current = this.createViewer?.(page, zoom) ?? null;
    // Nicht abwarten: Ein großes Dokument oder eine Passwortabfrage soll den Tab nicht aufhalten.
    void this.current?.load();
  }

  /** Springt zu `#page=3` aus einem Link. */
  revealSubpath(subpath: string): void {
    const { page, range } = parsePdfSubpath(subpath);
    if (page === undefined) return;
    if (range) this.current?.revealRange(page, range);
    else this.current?.goToPage(page);
    this.current?.focus();
  }

  onDocumentChange(): void {
    this.current?.onDocumentChange();
  }

  protected override async onOpen(): Promise<void> {
    const { PdfViewer } = await import('./pdf-viewer');
    // Während des Nachladens geschlossen: nichts mehr anlegen.
    if (this.closed) return;
    const { vault, metadataCache, libraries, icons } = this.options;
    this.createViewer = (page, zoom) =>
      new PdfViewer({
        parentEl: this.contentEl,
        libraries,
        icons,
        page,
        zoom,
        read: () => {
          const file = this.currentFile;
          if (!file) return Promise.reject(new Error(t('pdf.noFile')));
          return vault.readBinary(file);
        },
        name: () => this.currentFile?.name ?? 'PDF',
        quote: async (quote) => {
          const file = this.currentFile;
          if (!file) return;
          const { insertQuote } = await import('./insert-quote');
          await insertQuote(quote, {
            workspace: this.leaf.workspace,
            vault,
            metadataCache,
            file,
            document: this.contentEl.ownerDocument,
          });
        },
        pageLink: (number) => {
          const file = this.currentFile;
          return file ? pdfPageLink(metadataCache.fileToLinktext(file, '', false), number) : '';
        },
      });
    const stop = vault.on((event) => this.followVault(event));
    this.disposables.add(stop);
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.clear();
  }

  private clear(): void {
    this.current?.destroy();
    this.current = null;
    this.contentEl.replaceChildren();
  }

  private showEmpty(reason: string | null): void {
    const el = this.contentEl.ownerDocument.createElement('div');
    el.className = 'pdf-status';
    el.textContent = reason ?? t('pdf.notOpen');
    this.contentEl.append(el);
  }

  private followVault(event: VaultEvent): void {
    if (!(event.entry instanceof VaultFile) || event.entry !== this.currentFile) return;
    switch (event.type) {
      case 'modify':
        void this.current?.load();
        return;
      case 'rename':
        this.updateHeader();
        return;
      case 'delete':
        this.currentFile = null;
        this.clear();
        this.leaf.detach();
        return;
      case 'create':
        return;
    }
  }
}
