import { t } from '@mycel/i18n';
import { openSearchPanel } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';
import {
  MARKDOWN_VIEW_TYPE,
  type FoldInfo,
  MarkdownView as MarkdownRuntime,
  type MarkdownPreview,
  type MarkdownViewMode,
} from '@mycel/api-v2';
import type { App } from '../api/app';
import { workbenchOf } from '../api/app-context';
import { setIcon } from '../api/icons';
import { MarkdownRenderer } from '../api/markdown';
import { CodeMirrorEditor, type EditorClickableToken } from '../editor/codemirror-editor';
import type { Editor, EditorPosition } from '../editor/editor';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import type { TFile } from '../vault/files';
import { internalViews } from './internal-view-base';
import { runtimeOfLeaf } from './leaf-context';
import { TextFileView } from './text-file-view';
import type { View, ViewStateResult } from './view';
import type { PaneType } from './workspace';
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

/**
 * Der Editor in der Markdown-View als Teilansicht (`MarkdownEditView`). Inoffiziell (Bauplan 6.2,
 * Stufe 3) kommen `cm`, `editorEl` und `triggerClickableToken` dazu, an denen Plugins hängen.
 */
export class MarkdownEditView implements MarkdownSubView, MarkdownFileInfo {
  app: App;
  hoverPopover: unknown = null;
  readonly clipboardManager = new MarkdownClipboardManager();
  /** Inoffiziell: Plugins durchsuchen `currentMode` wie eine Komponente nach Kindern. */
  readonly _children: never[] = [];
  /** Quelltext statt Live-Vorschau; Mycel kennt nur die Live-Vorschau. */
  sourceMode = false;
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

  get cm(): EditorView {
    return runtimeOf(this.#view).editorView;
  }

  /** Die CodeMirror-View, in die gerade getippt wird; hier immer {@link cm}. */
  get activeCM(): EditorView {
    return this.cm;
  }

  /** `.markdown-source-view`, um den Editor herum. */
  get editorEl(): HTMLElement {
    return this.cm.dom.parentElement ?? this.cm.dom;
  }

  get containerEl(): HTMLElement {
    return this.editorEl;
  }

  /** Den Quelltext-Modus gibt es in Mycel nicht; der Editor bleibt in der Live-Vorschau. */
  toggleSource(): void {}

  /**
   * Folgt einem Link oder Tag aus `editor.getClickableTokenAt`. Plugins rufen das für eigene
   * Kürzel oder wickeln es ein, um Links abzufangen.
   */
  triggerClickableToken(
    token: Pick<EditorClickableToken, 'type' | 'text'>,
    newLeaf?: PaneType | boolean,
  ): void {
    const { app, file } = this;
    if (token.type === 'tag') {
      app.internalPlugins
        .getEnabledPluginById('global-search')
        ?.openGlobalSearch?.(`tag:#${token.text.replace(/^#/, '')}`);
      return;
    }
    if (token.type === 'external-link') {
      this.cm.dom.ownerDocument.defaultView?.open(token.text, '_blank');
      return;
    }
    app.workspace
      .openLinkText(token.text, file?.path ?? '', newLeaf)
      .catch((error: unknown) => console.error(`„${token.text}“ ließ sich nicht öffnen:`, error));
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

/** Was {@link MarkdownView.setEphemeralState} versteht; alles darf fehlen. */
interface MarkdownEphemeralState {
  readonly subpath?: string;
  readonly line?: number;
  /** Treffer als Offsets im Text `content`. */
  readonly match?: { readonly content?: string; readonly matches?: readonly [number, number][] };
  readonly cursor?: { readonly from?: EditorPosition; readonly to?: EditorPosition };
  readonly scroll?: number;
  readonly focus?: boolean;
}

/** `.view-actions` in der Kopfzeile des Editors; bei Bedarf angelegt. */
function actionsElOf(runtime: MarkdownRuntime): HTMLElement {
  const existing = runtime.headerEl.querySelector<HTMLElement>(':scope > .view-actions');
  if (existing) return existing;
  const actionsEl = runtime.headerEl.ownerDocument.createElement('div');
  actionsEl.className = 'view-actions';
  runtime.headerEl.append(actionsEl);
  return actionsEl;
}

/** Die Markdown-View aus API v2 hinter einer Hülle. */
const runtimes = new WeakMap<MarkdownView, MarkdownRuntime>();

function runtimeOf(view: MarkdownView): MarkdownRuntime {
  const runtime = runtimes.get(view);
  if (!runtime) throw new Error(t('pluginErrors.unknownMarkdownView'));
  return runtime;
}

/** Editoren zu Views, die ein Plugin selbst erzeugt hat. */
const ownEditors = new WeakMap<View, MarkdownRuntime>();

/** Der Editor hinter einer `MarkdownView`, die ein Plugin erzeugt hat; sonst `null`. */
export function ownEditorOf(view: View): MarkdownRuntime | null {
  return ownEditors.get(view) ?? null;
}

/** Ein Editor wie in einem Tab mit einer Notiz, mit allen Erweiterungen, noch ohne Datei. */
function createEditor(app: App, leaf: WorkspaceLeaf): MarkdownRuntime {
  const factory = workbenchOf(app).views.get(MARKDOWN_VIEW_TYPE);
  const view = factory?.(runtimeOfLeaf(leaf));
  if (!(view instanceof MarkdownRuntime)) throw new Error(t('pluginErrors.noMarkdownEditor'));
  return view;
}

/**
 * Die Markdown-View, wie Plugins sie sehen (Bauplan 6.2, Stufe 1): `leaf.view`,
 * `getActiveViewOfType(MarkdownView)` und `workspace.activeEditor` liefern sie für jeden Tab mit
 * einer Notiz. Sie ist eine Hülle um den Editor aus API v2 und teilt mit ihm DOM, Text und Datei;
 * `editor` rechnet Zeilen und Zeichen auf CodeMirror um.
 *
 * Mycel öffnet sie für `.md`-Dateien. Plugins leiten auch eigene Views davon ab und zeigen sie mit
 * `leaf.open(view)` ohne Datei: Excalidraw bearbeitet so das Markdown eines Bildes in seiner
 * Zeichnung. Dann läuft beim Speichern {@link save} der Unterklasse, wo sonst die Datei
 * geschrieben würde.
 */
export class MarkdownView extends TextFileView implements MarkdownFileInfo {
  editor: Editor;
  previewMode: MarkdownPreviewView;
  hoverPopover: unknown = null;
  readonly #editMode: MarkdownEditView;
  #metadataEditor: MetadataEditorView | null = null;
  #inlineTitleEl: HTMLElement | null = null;

  constructor(leaf: WorkspaceLeaf, source?: MarkdownRuntime) {
    super(leaf);
    const runtime = source ?? createEditor(this.app, leaf);
    runtimes.set(this, runtime);
    if (!source) {
      ownEditors.set(this, runtime);
      internalViews.set(runtime, this);
    }
    this.containerEl = runtime.containerEl;
    this.contentEl = runtime.contentEl;
    // Die Basisklasse hat eine eigene Kopfzeile angelegt; zu sehen ist nur die des Editors.
    this.headerEl = runtime.headerEl;
    this.titleEl = runtime.titleEl;
    this.titleContainerEl = runtime.titleEl.parentElement ?? runtime.headerEl;
    this.actionsEl = actionsElOf(runtime);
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
    this.#editMode = new MarkdownEditView(this);
    this.editor = new CodeMirrorEditor(runtime, this.#editMode);
    this.previewMode = new MarkdownPreviewView(this, () => runtime.preview ?? null);
    // Plugins hängen Kinder an die View (`addChild`, `registerEvent`); sie leben so lange wie sie.
    this.load();
    runtime.onClosed(() => this.unload());
    if (!source) runtime.editWithoutFile(() => this.save());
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

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): der Titel über dem Text. Mycel zeigt ihn nur in der
   * Kopfzeile; Plugins, die ihn verstecken oder etwas daneben hängen, bekommen ein loses Element.
   */
  get inlineTitleEl(): HTMLElement {
    if (!this.#inlineTitleEl) {
      const { ownerDocument } = this.contentEl;
      this.#inlineTitleEl = ownerDocument.createElement('div');
      this.#inlineTitleEl.className = 'inline-title';
      ownerDocument.createElement('div').append(this.#inlineTitleEl);
    }
    this.#inlineTitleEl.textContent = this.file?.basename ?? '';
    return this.#inlineTitleEl;
  }

  /** Inoffiziell (Stufe 3): der Text, der auf der Festplatte steht. */
  get lastSavedData(): string {
    return runtimeOf(this).lastSavedText;
  }

  /** Inoffiziell (Stufe 3): ob der Editor gerade schreibt. */
  get saving(): boolean {
    return runtimeOf(this).isSaving;
  }

  /** Die beiden Teilansichten unter ihren Namen in `getMode()`. */
  get modes(): { readonly source: MarkdownEditView; readonly preview: MarkdownPreviewView } {
    return { source: this.#editMode, preview: this.previewMode };
  }

  /** Auswahl und Scrollposition; gegeben an {@link setEphemeralState} stellt es sie wieder her. */
  override getEphemeralState(): Record<string, unknown> {
    return {
      cursor: { from: this.editor.getCursor('from'), to: this.editor.getCursor('to') },
      scroll: this.currentMode.getScroll(),
    };
  }

  /**
   * Springt in der Notiz: zu `subpath` (`#Abschnitt`), `line` (ab 0), einem Treffer `match` oder
   * `cursor` und `scroll`; `focus` setzt den Fokus. Damit öffnen Plugins Suchtreffer und Aufgaben
   * (Quick Switcher++, Notebook Navigator, Checklist).
   */
  override setEphemeralState(state: unknown): void {
    if (typeof state !== 'object' || state === null) return;
    const { subpath, line, match, cursor, scroll, focus } = state as MarkdownEphemeralState;
    const runtime = runtimeOf(this);
    if (typeof subpath === 'string' && subpath) runtime.revealSubpath(subpath);
    if (typeof line === 'number') {
      runtime.revealRange(this.editor.posToOffset({ line, ch: 0 }));
    }
    const range = match?.matches?.[0];
    if (range) runtime.revealRange(range[0], range[1]);
    if (cursor?.from) this.editor.setSelection(cursor.from, cursor.to ?? cursor.from);
    if (typeof scroll === 'number') this.currentMode.applyScroll(scroll);
    if (focus && this.getMode() === 'source') this.editor.focus();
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
    // Ohne Datei hat nur eine Unterklasse etwas zu speichern; von ihr kommt der Aufruf hierher.
    if (this.file || !ownEditors.has(this)) await runtimeOf(this).save();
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
