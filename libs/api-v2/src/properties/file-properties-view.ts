import { t } from '@mycel/i18n';
import {
  describeError,
  parseLinktext,
  type MetadataCache,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { updateFrontMatter } from '@mycel/markdown';
import { MarkdownView, MARKDOWN_VIEW_TYPE } from '../editor/markdown-view';
import type { IconRegistry } from '../icons/icon-registry';
import { Keymap } from '../keymap/keymap';
import { toDisposable } from '../lifecycle/disposable';
import { createLinkOpener } from '../markdown/link-opener';
import { showNotice } from '../notice/notice';
import { BaseView } from '../views/view';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { Properties } from './properties';
import {
  PropertiesEditor,
  type FrontmatterData,
  type FrontmatterUpdate,
  type PropertyLinks,
} from './properties-editor';

/** View-Typ wie beim Kern-Plugin `properties`, damit `getLeavesOfType('file-properties')` greift. */
export const FILE_PROPERTIES_VIEW_TYPE = 'file-properties';

export interface FilePropertiesViewOptions {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly properties: Properties;
  readonly icons?: IconRegistry | null;
}

/**
 * Eigenschaften der aktiven Notiz in einer Seitenleiste (Bauplan 5, P4: Properties), als reines
 * DOM mit demselben Editor wie über dem Text.
 *
 * Gelesen wird aus dem Index. Geschrieben wird über einen offenen Editor derselben Datei, damit
 * dort nichts Ungespeichertes überschrieben wird und Rückgängig greift, und sofort gespeichert;
 * ohne offenen Editor direkt in die Datei. Die Anzeige folgt der Änderung sofort, nicht erst dem
 * Index.
 */
export class FilePropertiesView extends BaseView {
  private readonly vault: Vault;
  private readonly metadataCache: MetadataCache;
  private readonly editor: PropertiesEditor;
  private readonly emptyEl: HTMLElement;
  private file: VaultFile | null = null;
  private data: FrontmatterData | null = null;

  constructor(leaf: WorkspaceLeaf, options: FilePropertiesViewOptions) {
    super(leaf);
    this.vault = options.vault;
    this.metadataCache = options.metadataCache;
    const document = this.contentEl.ownerDocument;
    this.editor = new PropertiesEditor({
      document,
      properties: options.properties,
      icons: options.icons ?? null,
      links: this.createLinks(leaf),
      onChange: (update) => void this.apply(update),
    });
    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'pane-empty';
    this.emptyEl.textContent = 'Keine Notiz geöffnet.';
    this.contentEl.classList.add('file-properties-view');
    this.contentEl.append(this.editor.containerEl, this.emptyEl);

    this.disposables.add(
      toDisposable(
        leaf.workspace.on((event) => {
          if (event.type === 'active-leaf-change' || event.type === 'layout-change') this.follow();
        }),
      ),
    );
    this.disposables.add(
      toDisposable(
        this.metadataCache.on((event) => {
          if (event.type === 'changed' && event.file === this.file) this.show(event.file);
          // Ein neu angelegtes Ziel ist nicht mehr `is-unresolved`.
          if (event.type === 'resolved') this.editor.refresh();
        }),
      ),
    );
    this.disposables.add(options.properties.onChange(() => this.editor.refresh()));
    this.show(null);
  }

  getViewType(): string {
    return FILE_PROPERTIES_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.noteProperties');
  }

  override getIcon(): string {
    return 'info';
  }

  /** Die Notiz, deren Eigenschaften die View zeigt. */
  get currentFile(): VaultFile | null {
    return this.file;
  }

  protected override async onOpen(): Promise<void> {
    this.follow();
  }

  /** Neue Zeile anlegen und ihren Namen fokussieren. */
  addProperty(): void {
    if (this.file) this.editor.addProperty();
  }

  /**
   * Links in Werten öffnen wie die übrigen Seitenleisten (Backlinks, Lesezeichen): fehlende
   * Notizen entstehen, Strg bzw. ⌘ oder die mittlere Maustaste öffnet einen neuen Tab. Ohne Strg
   * landet die Notiz im zuletzt aktiven Inhalts-Tab, nicht in der Seitenleiste.
   */
  private createLinks(leaf: WorkspaceLeaf): PropertyLinks {
    const open = createLinkOpener({
      workspace: leaf.workspace,
      vault: this.vault,
      metadataCache: this.metadataCache,
      follow: true,
    });
    const sourcePath = () => this.file?.path ?? '';
    return {
      click: (event) => {
        const target = event.target as Element | null;
        const linktext = target?.closest<HTMLElement>('a.internal-link')?.dataset['href'];
        if (!linktext) return;
        void Promise.resolve(open(linktext, sourcePath(), Keymap.isModEvent(event))).catch(
          (error: unknown) => {
            console.error(`Link „${linktext}“ ließ sich nicht öffnen:`, error);
            showNotice(this.contentEl.ownerDocument, describeError(error));
          },
        );
      },
      resolves: (linktext) => {
        const { path } = parseLinktext(linktext);
        return path === '' || this.metadataCache.getFirstLinkpathDest(path, sourcePath()) !== null;
      },
    };
  }

  /** Folgt dem zuletzt aktiven Inhalts-Tab, wenn er eine Notiz zeigt. */
  private follow(): void {
    const path = this.leaf.workspace.getActiveFile();
    const file = path ? this.vault.getFile(path) : null;
    const note = file?.extension === 'md' ? file : null;
    if (note === this.file) return;
    this.file = note;
    this.show(note);
  }

  private show(file: VaultFile | null): void {
    this.emptyEl.hidden = file !== null;
    this.editor.containerEl.hidden = file === null;
    const frontmatter = file ? this.metadataCache.getFileCache(file)?.frontmatter : null;
    this.data = frontmatter ? { ...frontmatter } : file ? {} : null;
    this.editor.setReadOnly(file === null);
    this.editor.setProperties(this.data);
  }

  private async apply(update: FrontmatterUpdate): Promise<void> {
    const file = this.file;
    if (!file) return;
    const next = structuredClone(this.data ?? {});
    update(next);
    this.data = next;
    this.editor.setProperties(next);

    const view = this.leaf.workspace
      .getLeavesOfType(MARKDOWN_VIEW_TYPE)
      .map((leaf) => leaf.view)
      .find((candidate): candidate is MarkdownView => {
        return candidate instanceof MarkdownView && candidate.file === file;
      });
    try {
      if (view) {
        if (view.applyFrontmatter(update)) await view.save();
      } else {
        await this.vault.process(file, (text) => updateFrontMatter(text, update));
      }
    } catch (error) {
      console.error(`Eigenschaften von „${file.path}“ ließen sich nicht speichern:`, error);
      this.show(file);
    }
  }
}
