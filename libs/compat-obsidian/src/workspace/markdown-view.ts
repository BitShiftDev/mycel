import { openSearchPanel } from '@codemirror/search';
import {
  MARKDOWN_VIEW_TYPE,
  type FoldInfo,
  type MarkdownPreview,
  type MarkdownView as MarkdownRuntime,
  type MarkdownViewMode,
} from '@mycel/api-v2';
import type { App } from '../api/app';
import { setIcon } from '../api/icons';
import { MarkdownRenderer } from '../api/markdown';
import { CodeMirrorEditor } from '../editor/codemirror-editor';
import type { Editor } from '../editor/editor';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import type { TFile } from '../vault/files';
import { TextFileView } from './text-file-view';
import type { ViewStateResult } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';
import { MetadataEditorView } from './metadata-editor';

/** Bearbeiten oder Lesen (`MarkdownSubView` in `obsidian.d.ts`). */
export interface MarkdownSubView {
  getScroll(): number;
  applyScroll(scroll: number): void;
  get(): string;
  set(data: string, clear: boolean): void;
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): zugeklappte Abschnitte als Zeilen ab 0. Templater bewahrt
   * sie beim Einfügen einer Vorlage, Excalidraw klappt damit die Abschnitte seiner Zeichnungen zu.
   * Beide Teilansichten teilen dieselbe Faltung, die des Editors.
   */
  getFoldInfo(): FoldInfo | null;
  /** Inoffiziell: klappt genau diese Abschnitte zu und alle anderen auf. */
  applyFoldInfo(info: FoldInfo): void;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): was beim Ziehen und Einfügen passiert. PDF++ wickelt diese
 * Methoden an der Klasse ein; Mycel behandelt Ziehen und Einfügen im Editor selbst und ruft sie
 * nicht auf.
 */
export class MarkdownClipboardManager {
  handlePaste(_event: ClipboardEvent): boolean {
    return false;
  }

  handleDragOver(_event: DragEvent): void {}

  handleDrop(_event: DragEvent): boolean {
    return false;
  }
}

/** Der Editor in der Markdown-View als Teilansicht (`MarkdownEditView`). */
export class MarkdownEditView implements MarkdownSubView, MarkdownFileInfo {
  app: App;
  hoverPopover: unknown = null;
  readonly clipboardManager = new MarkdownClipboardManager();
  /** Inoffiziell: Plugins durchsuchen `currentMode` wie eine Komponente nach Kindern. */
  readonly _children: never[] = [];
  readonly #view: MarkdownView;

  constructor(view: MarkdownView) {
    this.#view = view;
    this.app = view.app;
  }

  get file(): TFile | null {
    return this.#view.file;
  }

  get editor(): Editor {
    return this.#view.editor;
  }

  clear(): void {
    this.#view.clear();
  }

  get(): string {
    return this.#view.getViewData();
  }

  set(data: string, clear: boolean): void {
    this.#view.setViewData(data, clear);
  }

  getSelection(): string {
    return this.#view.editor.getSelection();
  }

  /** Scrollposition in Pixeln, wie in der Leseansicht. */
  getScroll(): number {
    return this.#view.editor.getScrollInfo().top;
  }

  applyScroll(scroll: number): void {
    this.#view.editor.scrollTo(null, scroll);
  }

  getFoldInfo(): FoldInfo | null {
    return runtimeOf(this.#view).getFoldInfo();
  }

  applyFoldInfo(info: FoldInfo): void {
    runtimeOf(this.#view).applyFoldInfo(info);
  }
}

/**
 * Die Leseansicht der Markdown-View (`MarkdownPreviewView`). Der Text kommt immer aus dem Editor,
 * der auch in der Leseansicht die Quelle bleibt; `rerender` stößt die Darstellung neu an.
 */
export class MarkdownPreviewView extends MarkdownRenderer implements MarkdownSubView {
  readonly #view: MarkdownView;
  readonly #preview: () => MarkdownPreview | null;

  constructor(view: MarkdownView, preview: () => MarkdownPreview | null) {
    const fallbackEl = view.containerEl.ownerDocument.createElement('div');
    super(view.app, fallbackEl);
    this.#view = view;
    this.#preview = preview;
    // Die Leseansicht entsteht im Editor erst nach dieser Hülle; deshalb erst beim Zugriff lesen.
    // Ohne Leseansicht bleibt ein leeres, nicht eingehängtes Element.
    Object.defineProperty(this, 'containerEl', {
      get: () => preview()?.containerEl ?? fallbackEl,
      set: () => undefined,
      configurable: true,
      enumerable: true,
    });
  }

  get file(): TFile | null {
    return this.#view.file;
  }

  get(): string {
    return this.#view.getViewData();
  }

  set(data: string, clear: boolean): void {
    this.#view.setViewData(data, clear);
  }

  clear(): void {
    this.#preview()?.clear();
  }

  rerender(full?: boolean): void {
    void this.#preview()?.rerender(full);
  }

  getScroll(): number {
    return this.#preview()?.getScroll() ?? 0;
  }

  applyScroll(scroll: number): void {
    this.#preview()?.applyScroll(scroll);
  }

  getFoldInfo(): FoldInfo | null {
    return runtimeOf(this.#view).getFoldInfo();
  }

  applyFoldInfo(info: FoldInfo): void {
    runtimeOf(this.#view).applyFoldInfo(info);
  }
}

/** Die Markdown-View aus API v2 hinter einer Hülle. */
const runtimes = new WeakMap<MarkdownView, MarkdownRuntime>();

function runtimeOf(view: MarkdownView): MarkdownRuntime {
  const runtime = runtimes.get(view);
  if (!runtime) throw new Error('Unbekannte MarkdownView: nicht von Mycel geöffnet.');
  return runtime;
}

/**
 * Die Markdown-View, wie Plugins sie sehen (Bauplan 6.2, Stufe 1): `leaf.view`,
 * `getActiveViewOfType(MarkdownView)` und `workspace.activeEditor` liefern sie für jeden Tab mit
 * einer Notiz. Sie ist eine Hülle um den Editor aus API v2 und teilt mit ihm DOM, Text und Datei;
 * `editor` rechnet Zeilen und Zeichen auf CodeMirror um.
 *
 * Plugins können die View nicht selbst erzeugen; Mycel öffnet sie für `.md`-Dateien.
 */
export class MarkdownView extends TextFileView implements MarkdownFileInfo {
  editor: Editor;
  previewMode: MarkdownPreviewView;
  hoverPopover: unknown = null;
  readonly #editMode: MarkdownEditView;
  #metadataEditor: MetadataEditorView | null = null;

  constructor(leaf: WorkspaceLeaf, runtime?: MarkdownRuntime) {
    super(leaf);
    if (!runtime) {
      throw new Error(
        'MarkdownView kann nicht von Plugins erzeugt werden; Mycel öffnet sie für Notizen.',
      );
    }
    runtimes.set(this, runtime);
    this.containerEl = runtime.containerEl;
    this.contentEl = runtime.contentEl;
    // `file` und `data` folgen dem Editor; als Felder der Basisklassen würden sie veralten.
    Object.defineProperties(this, {
      file: {
        get: () => {
          const path = runtime.file?.path;
          return path === undefined ? null : this.app.vault.getFileByPath(path);
        },
        set: () => undefined,
        configurable: true,
        enumerable: true,
      },
      data: {
        get: () => runtime.getViewData(),
        set: () => undefined,
        configurable: true,
        enumerable: true,
      },
    });
    this.requestSave = () => runtime.requestSave();
    this.editor = new CodeMirrorEditor(runtime);
    this.#editMode = new MarkdownEditView(this);
    this.previewMode = new MarkdownPreviewView(this, () => runtime.preview ?? null);
    // Plugins hängen Kinder an die View (`addChild`, `registerEvent`); sie leben so lange wie sie.
    this.load();
    runtime.onClosed(() => this.unload());
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): die Zeilen der Eigenschaften dieser Notiz. */
  get metadataEditor(): MetadataEditorView {
    this.#metadataEditor ??= new MetadataEditorView(this, (update) =>
      runtimeOf(this).applyFrontmatter(update),
    );
    return this.#metadataEditor;
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): die Teilansicht zum Bearbeiten. */
  get editMode(): MarkdownEditView {
    return this.#editMode;
  }

  /** Die gerade sichtbare Teilansicht. */
  get currentMode(): MarkdownSubView {
    return this.getMode() === 'preview' ? this.previewMode : this.#editMode;
  }

  getViewType(): string {
    return MARKDOWN_VIEW_TYPE;
  }

  override getDisplayText(): string {
    return runtimeOf(this).getDisplayText();
  }

  override getIcon(): string {
    return runtimeOf(this).getIcon();
  }

  override getState(): Record<string, unknown> {
    return runtimeOf(this).getState();
  }

  /** `{ file, mode }` wie im Layout; `mode: 'preview'` schaltet in die Leseansicht. */
  override async setState(state: unknown, _result: ViewStateResult): Promise<void> {
    if (typeof state !== 'object' || state === null) return;
    await runtimeOf(this).setState({ ...(state as Record<string, unknown>) });
  }

  getMode(): MarkdownViewMode {
    return runtimeOf(this).getMode();
  }

  getViewData(): string {
    return runtimeOf(this).getViewData();
  }

  setViewData(data: string, clear: boolean): void {
    runtimeOf(this).setViewData(data, clear);
  }

  /** Verwirft den Rückgängig-Verlauf; der Text bleibt, damit nichts ungewollt gespeichert wird. */
  clear(): void {
    runtimeOf(this).clearHistory();
  }

  override async save(clear?: boolean): Promise<void> {
    await runtimeOf(this).save();
    if (clear) this.clear();
  }

  /** Laden und Speichern beim Dateiwechsel übernimmt der Editor selbst. */
  override async onLoadFile(_file: TFile): Promise<void> {}

  override async onUnloadFile(_file: TFile): Promise<void> {}

  /** Öffnet die Suche im Editor; in der Leseansicht gibt es noch keine. */
  showSearch(_replace?: boolean): void {
    if (this.getMode() === 'source') openSearchPanel(runtimeOf(this).editorView);
  }

  override addAction(
    icon: string,
    title: string,
    callback: (evt: MouseEvent) => unknown,
  ): HTMLElement {
    const button = runtimeOf(this).addAction(title, (evt) => void callback(evt));
    setIcon(button, icon);
    return button;
  }

  override canAcceptExtension(extension: string): boolean {
    return extension === 'md';
  }
}
