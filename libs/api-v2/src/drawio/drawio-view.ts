import { t } from '@mycel/i18n';
import { VaultFile, type Vault, type VaultEvent } from '@mycel/core';
import type { IconRegistry } from '../icons/icon-registry';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { DrawioViewer, DrawioZoom } from './drawio-viewer';

export const DRAWIO_VIEW_TYPE = 'mycel-drawio';
export const DRAWIO_EXTENSION = 'drawio';

export interface DrawioViewOptions {
  readonly vault: Vault;
  readonly icons?: IconRegistry | undefined;
  /** Öffnet die Datei zum Bearbeiten; ohne sie fehlt der Knopf. */
  readonly openExternally?: ((file: VaultFile) => void) | undefined;
}

function zoomFrom(value: unknown): DrawioZoom | undefined {
  return value === 'fit' || (typeof value === 'number' && value > 0) ? value : undefined;
}

/**
 * Eine `.drawio`-Datei zum Ansehen. Bearbeiten lässt sie sich weiter in draw.io; ändert sich die
 * Datei dort, zeigt der Tab gleich den neuen Stand. Zeichner und maxGraph kommen erst mit dem
 * ersten Diagramm.
 */
export class DrawioView extends BaseView {
  private viewer: DrawioViewer | null = null;
  private currentFile: VaultFile | null = null;
  private closed = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly options: DrawioViewOptions,
  ) {
    super(leaf);
  }

  get file(): VaultFile | null {
    return this.currentFile;
  }

  getViewType(): string {
    return DRAWIO_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? t('tabs.diagram');
  }

  protected override getHeaderPath(): string | null {
    return this.currentFile?.path ?? null;
  }

  override getIcon(): string {
    return 'workflow';
  }

  override getState(): Record<string, unknown> {
    if (!this.currentFile) return {};
    const { viewer } = this;
    return {
      file: this.currentFile.path,
      ...(viewer ? { page: viewer.page, zoom: viewer.zoom } : {}),
    };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const file = typeof path === 'string' ? this.options.vault.getFile(path) : null;
    const page = typeof state['page'] === 'string' ? state['page'] : undefined;
    const zoom = zoomFrom(state['zoom']);
    if (file !== null && file === this.currentFile) {
      if (zoom !== undefined) this.viewer?.setZoom(zoom);
      if (page !== undefined && page !== this.viewer?.page) this.viewer?.showPage(page);
      return;
    }
    this.clear();
    this.currentFile = file;
    this.updateHeader();
    if (!file) {
      const el = this.contentEl.ownerDocument.createElement('div');
      el.className = 'pdf-status';
      el.textContent =
        typeof path === 'string' ? `„${path}“ gibt es nicht (mehr).` : 'Kein Diagramm geöffnet.';
      this.contentEl.append(el);
      return;
    }
    const { DrawioViewer } = await import('./drawio-viewer');
    if (this.closed || this.currentFile !== file) return;
    const { icons, openExternally } = this.options;
    this.viewer = new DrawioViewer({
      parentEl: this.contentEl,
      icons,
      page,
      zoom,
      name: () => this.currentFile?.name ?? file.name,
      open: openExternally && {
        label: 'Im Standardprogramm öffnen',
        run: () => this.currentFile && openExternally(this.currentFile),
      },
    });
    await this.read(file);
  }

  /** Zeigt die Seite aus einem Link wie `Prozess.drawio#Seite-2`. */
  revealSubpath(subpath: string): void {
    this.viewer?.showPage(subpath.replace(/^#/, ''));
    this.viewer?.focus();
  }

  protected override async onOpen(): Promise<void> {
    this.disposables.add(this.options.vault.on((event) => this.followVault(event)));
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.clear();
  }

  private async read(file: VaultFile): Promise<void> {
    await this.viewer?.setText(await this.options.vault.cachedRead(file));
  }

  private clear(): void {
    this.viewer?.destroy();
    this.viewer = null;
    this.contentEl.replaceChildren();
  }

  private followVault(event: VaultEvent): void {
    const { entry } = event;
    if (!(entry instanceof VaultFile) || entry !== this.currentFile) return;
    if (event.type === 'modify') {
      void this.read(entry).catch((error: unknown) =>
        console.error('Diagramm ließ sich nicht neu lesen:', error),
      );
    } else if (event.type === 'rename') {
      this.updateHeader();
    } else if (event.type === 'delete') {
      this.currentFile = null;
      this.clear();
      this.leaf.detach();
    }
  }
}
