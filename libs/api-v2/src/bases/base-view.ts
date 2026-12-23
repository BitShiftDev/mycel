import { keepMine, VaultFile, type VaultEvent } from '@mycel/core';
import type { BasesEnvironment } from '@mycel/core/bases';
import { t } from '@mycel/i18n';
import type { HoverParent, PopoverHandle } from '../hover/hover-links';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { BaseViewer } from './base-viewer';

/** View-Typ und Dateiendung, unter denen Plugins Bases kennen. */
export const BASES_VIEW_TYPE = 'bases';
export const BASE_EXTENSION = 'base';

export interface BaseFileViewOptions {
  readonly renderer: MarkdownRenderService;
  readonly env: BasesEnvironment;
}

/**
 * Eine `.base`-Datei als Datenbank-Ansicht (Bauplan 5, P5: Bases). Die View ist die Hülle;
 * Oberfläche und Formelsprache kommen beim ersten Öffnen als eigener Chunk.
 */
export class BaseFileView extends BaseView implements HoverParent {
  /** Popover der Seitenvorschau zu einem Link in der Tabelle. */
  hoverPopover: PopoverHandle | null = null;
  private current: BaseViewer | null = null;
  private currentFile: VaultFile | null = null;
  private requestedView: string | undefined;
  /** Text, den die Oberfläche zuletzt von der Festplatte übernommen oder dorthin geschrieben hat. */
  private savedText = '';
  private createViewer: (() => BaseViewer) | null = null;
  private closed = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly options: BaseFileViewOptions,
  ) {
    super(leaf);
  }

  get file(): VaultFile | null {
    return this.currentFile;
  }

  /** Die Oberfläche der gezeigten Base, für Befehle. */
  get viewer(): BaseViewer | null {
    return this.current;
  }

  getViewType(): string {
    return BASES_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? 'Base';
  }

  protected override getHeaderPath(): string | null {
    return this.currentFile?.path ?? null;
  }

  override getIcon(): string {
    return 'table';
  }

  override getState(): Record<string, unknown> {
    if (!this.currentFile) return {};
    const view = this.current?.viewName ?? this.requestedView;
    return { file: this.currentFile.path, ...(view ? { view } : {}) };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const file = typeof path === 'string' ? this.options.env.vault.getFile(path) : null;
    const view = typeof state['view'] === 'string' ? state['view'] : undefined;
    if (file !== null && file === this.currentFile) {
      if (view !== undefined) this.current?.selectView(view);
      return;
    }
    await this.clear();
    this.currentFile = file;
    this.requestedView = view;
    this.updateHeader();
    if (!file) {
      this.showEmpty(typeof path === 'string' ? t('common.missing', { name: path }) : null);
      return;
    }
    this.current = this.createViewer?.() ?? null;
    await this.read();
  }

  /** Wechselt zur Ansicht aus einem Link wie `[[Bücher.base#Gelesen]]`. */
  revealSubpath(subpath: string): void {
    const name = subpath.replace(/^#/, '');
    if (name !== '') this.current?.selectView(name);
  }

  /** Speichert sofort, was noch offen ist. */
  async flush(): Promise<void> {
    await this.current?.flush();
  }

  protected override async onOpen(): Promise<void> {
    const { BaseViewer } = await import('./base-viewer');
    // Während des Nachladens geschlossen: nichts mehr anlegen.
    if (this.closed) return;
    const { renderer, env } = this.options;
    this.createViewer = () =>
      new BaseViewer({
        parentEl: this.contentEl,
        renderer,
        env,
        hoverParent: this,
        view: this.requestedView,
        thisFile: () => this.currentFile,
        onViewChange: (name) => (this.requestedView = name),
        save: async (text) => {
          const file = this.currentFile;
          if (!file) return;
          // YAML verträgt keinen Abgleich nach Zeilen; Fremdes bleibt als Konfliktkopie erhalten.
          await env.vault.reconcile(file, (disk) => {
            const result = keepMine(this.savedText, text, disk ?? text);
            this.savedText = text;
            return result;
          });
        },
      });
    this.disposables.add(env.vault.on((event) => this.followVault(event)));
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.hoverPopover?.hide();
    await this.clear();
  }

  private async read(): Promise<void> {
    const file = this.currentFile;
    if (!file) return;
    try {
      const text = await this.options.env.vault.read(file);
      if (this.currentFile === file && this.current?.setText(text)) this.savedText = text;
    } catch (error) {
      console.error(`„${file.path}“ ließ sich nicht lesen:`, error);
      const detail = error instanceof Error ? error.message : String(error);
      await this.clear();
      this.showEmpty(t('bases.unreadable', { name: file.name, reason: detail }));
    }
  }

  /** Speichert Offenes und räumt die Oberfläche ab. */
  private async clear(): Promise<void> {
    const viewer = this.current;
    this.current = null;
    await viewer?.destroy();
    this.contentEl.replaceChildren();
  }

  private showEmpty(reason: string | null): void {
    const el = this.contentEl.ownerDocument.createElement('div');
    el.className = 'bases-empty';
    el.textContent = reason ?? t('bases.notOpen');
    this.contentEl.append(el);
  }

  private followVault(event: VaultEvent): void {
    if (!(event.entry instanceof VaultFile) || event.entry !== this.currentFile) return;
    switch (event.type) {
      case 'modify':
        void this.read();
        return;
      case 'rename':
        this.updateHeader();
        return;
      case 'delete':
        if (event.isExternal && this.current?.hasUnsavedChanges) {
          // Woanders gelöscht, hier gerade geändert: Das Speichern legt die Datei wieder an.
          void this.current.flush();
          return;
        }
        // Nichts mehr speichern: Die Datei soll nicht wieder entstehen.
        this.currentFile = null;
        void this.clear();
        this.leaf.detach();
        return;
      case 'create':
        return;
    }
  }
}
