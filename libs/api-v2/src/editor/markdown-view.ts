import { t } from '@mycel/i18n';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  Prec,
  Transaction,
  type Extension,
} from '@codemirror/state';
import { drawSelection, dropCursor, EditorView, keymap } from '@codemirror/view';
import {
  mergeText,
  normalizeLineEndings,
  resolveSubpath,
  textChanges,
  type Vault,
  type VaultEvent,
  type VaultFile,
} from '@mycel/core';
import {
  folding,
  foldInfoEffects,
  foldInfoOf,
  foldsChanged,
  internalLinkAt,
  loadFoldCommands,
  livePreview,
  mycelMarkdownLanguage,
  mycelSyntaxHighlighting,
  richPreview,
  spellcheck,
  updateFrontMatter,
  type FoldInfo,
} from '@mycel/markdown';
import type { HoverParent, PopoverHandle } from '../hover/hover-links';
import { toDisposable } from '../lifecycle/disposable';
import { MarkdownPreview } from '../markdown/markdown-preview';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { taskToggle } from '../markdown/toggle-task';
import { frontmatterProperties, propertiesDisplay } from '../properties/frontmatter-block';
import type { Properties } from '../properties/properties';
import {
  PropertiesEditor,
  type FrontmatterUpdate,
  type PropertyLinks,
} from '../properties/properties-editor';
import { lazyTableEditor, loadTableEditor } from '../table/lazy-table-editor';
import { BaseView } from '../views/view';
import { calloutPreview } from './callout-preview';
import { wrapEditorContent } from './editor-sizer';
import { embedPreview, refreshEmbedPreviews } from './embed-preview';
import type { EditorExtensionRegistry } from './editor-extensions';
import type { EditorContextMenu } from './editor-context-menu';
import type { EditorSuggestRegistry } from './editor-suggest';
import type { FoldStore } from './fold-store';
import { LazyEditorModule } from './lazy-extension';
import { linkClicks } from './link-clicks';
import type { RenderedBlockContext } from './rendered-block';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';

/** View-Typ für Markdown-Dateien, wie ihn Plugins mit `getLeavesOfType('markdown')` suchen. */
export const MARKDOWN_VIEW_TYPE = 'markdown';

/** Codeblöcke von Plugins im Editor; sie gehören nicht ins Startbundle. */
const codeBlocks = new LazyEditorModule(() => import('./code-block-preview'));

/** Codeblöcke der Leseansicht, als Quelltext oder schon von einem Plugin gerendert. */
const CODE_BLOCKS = 'pre > code, [class^="block-language-"]';

/** Bearbeiten mit Live Preview oder Lesen (`MarkdownViewModeType` in `obsidian.d.ts`). */
export type MarkdownViewMode = 'source' | 'preview';

/** Quelle der Hover-Links aus dem Editor; dort erscheint die Vorschau nur mit Strg bzw. ⌘. */
export const EDITOR_HOVER_SOURCE = 'editor';

/** Wartezeit nach der letzten Eingabe, bis gespeichert wird. */
export const DEFAULT_SAVE_DELAY_MS = 2000;

export interface MarkdownViewOptions {
  /** Millisekunden nach der letzten Eingabe bis zum Speichern; Standard 2 s. */
  readonly saveDelay?: number;
  /**
   * Fehler beim Speichern; Standard ist `console.error`. Die View versucht es beim nächsten
   * Anlass erneut; bis dahin meldet {@link MarkdownView.hasUnsavedChanges} den Text als offen.
   */
  readonly onSaveError?: (error: unknown, file: VaultFile, view: MarkdownView) => void;
  /** Für die Leseansicht; ohne ihn gibt es nur den Editor. */
  readonly renderer?: MarkdownRenderService;
  /** Erweiterungen von eigenen Funktionen und Plugins (`registerEditorExtension`). */
  readonly extensions?: EditorExtensionRegistry;
  /** Schwebende Vorschläge beim Tippen, etwa Slash-Befehle (`registerEditorSuggest`). */
  readonly suggests?: EditorSuggestRegistry;
  /** Kontextmenü des Editors (Rechtschreibung, Zwischenablage); ohne es gibt es keins. */
  readonly contextMenu?: EditorContextMenu;
  /** Eigenschaften als Editor über dem Text; ohne sie bleibt die Frontmatter YAML. */
  readonly properties?: Properties;
  /** Merkt sich zugeklappte Abschnitte je Notiz; ohne ihn beginnt jede Notiz aufgeklappt. */
  readonly folds?: FoldStore;
}

/** Die Eigenschaften-Editoren einer View: einer im Editor, einer in der Leseansicht. */
interface PropertiesParts {
  readonly properties: Properties;
  readonly source: PropertiesEditor;
  readonly preview: PropertiesEditor | null;
  readonly block: ReturnType<typeof frontmatterProperties>;
  readonly display: Compartment;
}

/** Kennzeichnet Änderungen, die von der Festplatte kommen und nicht gespeichert werden müssen. */
const fromDisk = Annotation.define<boolean>();

/** Strg+G gehört im Text der Karte oder dem Graphen; weitersuchen geht dort mit F3. */
const SEARCH_KEYMAP = searchKeymap.map((binding) =>
  binding.key === 'Mod-g' ? { ...binding, scope: 'search-panel' } : binding,
);

/**
 * Editor für Markdown-Dateien mit CodeMirror 6 und Live Preview (Bauplan 5, P1).
 *
 * Dateien sind die Wahrheit (Bauplan 1, Grundsatz 1): Die View speichert kurz nach der letzten
 * Eingabe und übernimmt Änderungen von der Festplatte, solange im Editor nichts Ungespeichertes
 * steht. Hat der Editor ungespeicherte Änderungen, führt das nächste Speichern beide Fassungen
 * zusammen. Wo beide dieselbe Stelle geändert haben, bleibt der Text des Editors, und der Vault
 * legt die andere Fassung als Konfliktkopie daneben ({@link Vault.reconcile}).
 *
 * Das DOM folgt der Struktur, die Plugins und Themes erwarten: `.markdown-source-view` mit
 * `.cm-editor` darin und daneben `.markdown-reading-view` für die Leseansicht (Bauplan 6.3). Die
 * Kompatibilitätsschicht bildet `MarkdownView`, `editor.cm` und `previewMode` darauf ab.
 *
 * Der Editor bleibt auch in der Leseansicht die Quelle des Texts: Aufgaben, die dort angeklickt
 * werden, ändern sein Dokument, und die Leseansicht folgt.
 */
export class MarkdownView extends BaseView implements HoverParent {
  readonly editorView: EditorView;
  /** Popover der Seitenvorschau zu einem Link in dieser View. */
  hoverPopover: PopoverHandle | null = null;
  /** Leseansicht; `null` ohne Renderer. */
  readonly preview: MarkdownPreview | null;
  private readonly sourceEl: HTMLElement;
  private readonly modeButton: HTMLElement | null = null;
  private mode: MarkdownViewMode = 'source';
  private currentFile: VaultFile | null = null;
  /**
   * Text, der nach bestem Wissen auf der Festplatte steht, mit den Zeilenenden des Editors.
   * Zugleich die gemeinsame Grundlage, wenn beide Seiten etwas geändert haben.
   */
  private savedText = '';
  /** Lesen und Speichern laufen nacheinander, sonst gälte ein veralteter Stand als gespeichert. */
  private diskQueue: Promise<unknown> = Promise.resolve();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Eigene Schreibvorgänge, die gerade laufen; deren `modify` ist kein Fremdzugriff. */
  private writesInFlight = 0;
  private readonly saveDelay: number;
  private readonly onSaveError: (error: unknown, file: VaultFile, view: MarkdownView) => void;
  /** Fehler des letzten Speicherns; `null`, sobald es wieder geklappt hat. */
  private saveError: unknown = null;
  private readonly renderer: MarkdownRenderService | null;
  private readonly extensionRegistry: EditorExtensionRegistry | null;
  private readonly suggestRegistry: EditorSuggestRegistry | null;
  private readonly contextMenu: EditorContextMenu | null;
  /** Hält die Erweiterungen aus der Registry, damit sie sich ohne neuen Zustand tauschen lassen. */
  private readonly registered = new Compartment();
  private readonly propertiesParts: PropertiesParts | null;
  private readonly foldStore: FoldStore | null;
  /** Speichert den Text, solange keine Datei offen ist, siehe {@link editWithoutFile}. */
  private saveDraft: (() => Promise<void>) | null = null;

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

    this.renderer = options.renderer ?? null;
    this.extensionRegistry = options.extensions ?? null;
    this.suggestRegistry = options.suggests ?? null;
    this.contextMenu = options.contextMenu ?? null;
    this.foldStore = options.folds ?? null;

    const document = this.contentEl.ownerDocument;
    this.propertiesParts = options.properties
      ? this.createPropertiesParts(options.properties, document)
      : null;
    this.sourceEl = document.createElement('div');
    this.sourceEl.className = 'markdown-source-view mod-cm6 is-live-preview';
    this.contentEl.append(this.sourceEl);
    // Erst den Editor, dann den Zustand: Erweiterungen aus der Registry dürfen beim Anlegen ihres
    // Zustands schon auf `editorView` zugreifen (`editorEditorField` der Kompatibilitätsschicht).
    this.editorView = new EditorView({ parent: this.sourceEl, root: document });
    wrapEditorContent(this.editorView);
    this.resetState('');
    this.disposables.add(toDisposable(vault.on((event) => this.followVault(event))));
    if (this.extensionRegistry) {
      this.disposables.add(this.extensionRegistry.onChange(() => this.reconfigureExtensions()));
    }

    const renderer = this.renderer;
    if (!renderer) {
      this.preview = null;
      return;
    }
    this.preview = new MarkdownPreview(renderer, {
      document,
      onToggleTask: (line) => this.toggleTask(line),
      hoverParent: this,
    });
    this.preview.containerEl.hidden = true;
    this.contentEl.append(this.preview.containerEl);
    if (this.propertiesParts?.preview) {
      this.preview.headerEl.append(this.propertiesParts.preview.containerEl);
      this.syncProperties();
    }
    this.modeButton = this.addAction('', () => void this.toggleMode());
    this.updateModeButton();
    this.disposables.add(
      toDisposable(
        renderer.metadataCache.on((event) => {
          // Neue oder gelöschte Dateien ändern, welche Links und Einbettungen ein Ziel haben.
          if (event.type !== 'resolved') return;
          if (this.mode === 'preview') this.preview?.refreshLinks();
          else refreshEmbedPreviews(this.editorView);
        }),
      ),
    );
    this.disposables.add(
      renderer.postProcessors.onCodeBlocksChange(() => {
        // Den Editor zeichnet `codeBlockPreview` selbst neu.
        const preview = this.preview;
        if (this.mode !== 'preview' || !preview?.previewEl.querySelector(CODE_BLOCKS)) return;
        void preview.rerender(true);
      }),
    );
    this.disposables.add(() => this.preview?.dispose());
    this.disposables.add(() => this.hoverPopover?.hide());
  }

  /** Die geöffnete Datei; `null`, wenn es sie nicht (mehr) gibt. */
  get file(): VaultFile | null {
    return this.currentFile;
  }

  /**
   * Macht den Editor ohne Datei bearbeitbar, etwa für Markdown, das ein Plugin woanders ablegt.
   * `save` läuft, wo sonst die Datei geschrieben würde, und holt sich den Text mit
   * {@link getViewData}. Öffnet die View später eine Datei, gilt wieder nur die.
   */
  editWithoutFile(save: () => Promise<void>): void {
    this.saveDraft = save;
    this.resetState(this.getViewData());
  }

  /** Ohne Datei gibt es nichts zu speichern, also auch nichts zu bearbeiten. */
  private get isWritable(): boolean {
    return this.currentFile !== null || this.saveDraft !== null;
  }

  getViewType(): string {
    return MARKDOWN_VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.currentFile?.basename ?? t('tabs.noFileTitle');
  }

  protected override getHeaderPath(): string | null {
    return this.currentFile?.path ?? null;
  }

  override getIcon(): string {
    return 'file-text';
  }

  override getState(): Record<string, unknown> {
    return this.currentFile ? { file: this.currentFile.path, mode: this.mode } : {};
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['file'];
    const mode = state['mode'];
    const file = typeof path === 'string' ? this.vault.getFile(path) : null;
    if (file === null || file !== this.currentFile) {
      this.saveFolds();
      await this.save();
      this.currentFile = file;
      this.updateHeader();
      await this.load(file);
    }
    if (mode === 'source' || mode === 'preview') await this.setMode(mode);
  }

  /** `source` beim Bearbeiten, `preview` in der Leseansicht. */
  getMode(): MarkdownViewMode {
    return this.mode;
  }

  /** Wechselt zwischen Bearbeiten und Lesen; ohne Renderer bleibt es beim Bearbeiten. */
  async setMode(mode: MarkdownViewMode): Promise<void> {
    const preview = this.preview;
    if (!preview || mode === this.mode) return;
    this.mode = mode;
    if (mode === 'preview') this.suggestRegistry?.close(this);
    this.sourceEl.hidden = mode === 'preview';
    preview.containerEl.hidden = mode === 'source';
    this.updateModeButton();
    this.leaf.updateHeader();
    if (mode === 'preview') {
      await this.renderPreview();
    }
    this.focus();
  }

  /** Setzt den Fokus in den Text, je nach Modus in den Editor oder die Leseansicht. */
  focus(): void {
    if (this.mode === 'source') this.editorView.focus();
    else this.preview?.previewEl.focus({ preventScroll: true });
  }

  /** Zwischen Bearbeiten und Lesen umschalten; das Kürzel Strg+E gehört zum Befehl dafür. */
  toggleMode(): Promise<void> {
    return this.setMode(this.mode === 'source' ? 'preview' : 'source');
  }

  /**
   * Springt zu einem Abschnitt (`#Überschrift`) oder Block (`#^id`) der Notiz, etwa nach einem
   * Klick auf `[[Notiz#Abschnitt]]`. Unbekannte Unterpfade bleiben ohne Wirkung.
   */
  revealSubpath(subpath: string): void {
    const file = this.currentFile;
    const cache = file ? this.renderer?.metadataCache.getFileCache(file) : null;
    const result = cache ? resolveSubpath(cache, subpath) : null;
    if (!result) return;
    if (this.mode === 'preview') {
      this.preview?.scrollToLine(result.start.line);
      return;
    }
    const pos = Math.min(result.start.offset, this.editorView.state.doc.length);
    this.editorView.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'start' }),
    });
  }

  /**
   * Markiert einen Bereich der Notiz (Offsets im Text) und scrollt dorthin, etwa für einen Treffer
   * aus den Backlinks; in der Leseansicht nur scrollen. Bereiche hinter dem Textende werden gekürzt.
   */
  revealRange(from: number, to = from): void {
    const doc = this.editorView.state.doc;
    const anchor = Math.max(0, Math.min(from, doc.length));
    const head = Math.max(anchor, Math.min(to, doc.length));
    if (this.mode === 'preview') {
      this.preview?.scrollToLine(doc.lineAt(anchor).number - 1);
      return;
    }
    this.editorView.dispatch({
      selection: { anchor, head },
      effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
    });
  }

  /** Der Editor merkt sich sein Dokument für Auswahl und Fokus; im Popout braucht er das neue. */
  onDocumentChange(document: Document): void {
    this.editorView.setRoot(document);
  }

  /** Aktueller Text im Editor. */
  getViewData(): string {
    return this.editorView.state.doc.toString();
  }

  /**
   * Ersetzt den Text im Editor und speichert ihn wie eine Eingabe. Mit `clear` beginnt der Editor
   * neu, ohne Rückgängig-Verlauf; sonst bleiben Cursor und Verlauf erhalten. Ohne Datei ist der
   * Text mit `clear` der gespeicherte: Wer ihn einsetzt, hat ihn gerade gelesen.
   */
  setViewData(text: string, clear = false): void {
    if (clear) {
      if (!this.currentFile) this.savedText = normalizeLineEndings(text);
      this.resetState(text);
      void this.renderPreview();
      if (text !== this.savedText) this.scheduleSave();
      return;
    }
    // Als Eingabe ohne `fromDisk`: Der Update-Listener plant das Speichern selbst.
    this.replaceDocument(this.getViewData(), text, false);
  }

  /** Verwirft den Rückgängig-Verlauf; der Text bleibt, damit nichts ungewollt gespeichert wird. */
  clearHistory(): void {
    this.resetState(this.getViewData());
  }

  /** Speichert nach der üblichen Wartezeit, wie nach einer Eingabe. */
  requestSave(): void {
    if (this.getViewData() !== this.savedText) this.scheduleSave();
  }

  /** Der Text, der nach bestem Wissen auf der Festplatte steht. */
  get lastSavedText(): string {
    return this.savedText;
  }

  /** Ob gerade ein eigener Schreibvorgang läuft. */
  get isSaving(): boolean {
    return this.writesInFlight > 0;
  }

  /** Ob der Editor Text enthält, der noch nicht auf der Festplatte steht. */
  hasUnsavedChanges(): boolean {
    return this.currentFile !== null && this.getViewData() !== this.savedText;
  }

  /** Fehler des letzten Speicherns, solange es nicht wieder geklappt hat; sonst `null`. */
  get lastSaveError(): unknown {
    return this.saveError;
  }

  /**
   * Speichert sofort, falls der Editor etwas Ungespeichertes enthält. Hat ein anderes Programm die
   * Datei inzwischen geändert, übernimmt der Editor dessen Änderungen dabei.
   */
  save(): Promise<void> {
    this.cancelScheduledSave();
    return this.enqueue(() => this.writeChanges());
  }

  /** Siehe {@link WorkspaceView.flush}. */
  flush(): Promise<void> {
    return this.save();
  }

  private async writeChanges(): Promise<void> {
    const file = this.currentFile;
    if (!file) return this.writeDraft();
    if (!this.hasUnsavedChanges()) return;
    this.writesInFlight++;
    try {
      this.savedText = await this.vault.reconcile(file, (disk) => {
        // Erst jetzt lesen: Während des Wartens kann weiterer Text dazugekommen sein.
        const mine = this.getViewData();
        const merged = mergeText(this.savedText, mine, disk ?? this.savedText);
        this.replaceDocument(mine, merged.text, true);
        return merged;
      });
      this.saveError = null;
    } catch (error) {
      // `savedText` bleibt, wie es war: Der nächste Anlass versucht es erneut.
      this.saveError = error;
      this.onSaveError(error, file, this);
    } finally {
      this.writesInFlight--;
    }
  }

  private async writeDraft(): Promise<void> {
    const text = this.getViewData();
    if (!this.saveDraft || text === this.savedText) return;
    try {
      await this.saveDraft();
      this.savedText = text;
    } catch (error) {
      // `savedText` bleibt, wie es war: Der nächste Anlass versucht es erneut.
      console.error('Speichern des Textes ohne Datei fehlgeschlagen:', error);
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.diskQueue.then(task);
    this.diskQueue = result.catch(() => undefined);
    return result;
  }

  /**
   * Ändert die Frontmatter im Editor, etwa aus dem Eigenschaften-Editor; gespeichert wird wie nach
   * einer Eingabe, Rückgängig nimmt die Änderung zurück. Liefert, ob die Änderung angewendet
   * werden konnte (nicht ohne Datei und nicht bei ungültigem YAML).
   */
  applyFrontmatter(update: FrontmatterUpdate): boolean {
    if (!this.isWritable) return false;
    const current = this.getViewData();
    let next: string;
    try {
      next = updateFrontMatter(current, update);
    } catch (error) {
      console.error('Eigenschaften ließen sich nicht ändern:', error);
      return false;
    }
    if (next === current) {
      // Nichts geändert, aber ein Feld zeigt vielleicht noch die verworfene Eingabe.
      this.propertiesParts?.source.refresh();
      this.propertiesParts?.preview?.refresh();
      return true;
    }
    this.replaceDocument(current, next, false);
    return true;
  }

  /**
   * Befehl „Eigenschaft hinzufügen“: legt bei Bedarf einen leeren Frontmatter-Block an und setzt
   * den Fokus in eine neue Zeile. Liefert `false`, wenn Eigenschaften hier nicht als Editor
   * erscheinen (ohne Datei, mit `hidden`/`source` oder bei ungültigem YAML).
   */
  /** Setzt eine leere Tabelle an den Cursor (nur im Editor); der Cursor landet in ihrer ersten Zelle. */
  async insertTable(columns = 3, rows = 2): Promise<void> {
    if (this.mode !== 'source' || !this.isWritable) return;
    const { insertTable } = await loadTableEditor();
    insertTable(this.editorView, columns, rows);
  }

  addProperty(): boolean {
    const parts = this.propertiesParts;
    if (!parts || !this.isWritable || parts.properties.documentDisplay !== 'visible') return false;
    const block = this.editorView.state.field(parts.block.field).block;
    if (block?.data === null) return false;
    if (!block) {
      const eol = this.editorView.state.doc.line(1).text.endsWith('\r') ? '\r\n' : '\n';
      this.editorView.dispatch({ changes: { from: 0, insert: `---${eol}---${eol}` } });
    }
    if (this.mode === 'preview') {
      parts.preview?.addProperty();
    } else {
      this.editorView.dispatch({ effects: EditorView.scrollIntoView(0, { y: 'start' }) });
      parts.source.addProperty();
    }
    return true;
  }

  /**
   * Die zugeklappten Abschnitte als Zeilen ab 0, wie Plugins sie mit `getFoldInfo()` lesen
   * (Bauplan 6.2, Stufe 3). In der Leseansicht dieselben wie im Editor.
   */
  getFoldInfo(): FoldInfo {
    return foldInfoOf(this.editorView.state);
  }

  /** Klappt genau die angegebenen Abschnitte zu und alle anderen auf (`applyFoldInfo`). */
  applyFoldInfo(info: FoldInfo): void {
    this.editorView.dispatch({ effects: foldInfoEffects(this.editorView.state, info) });
  }

  /** Klappt den Abschnitt um den Cursor zu oder auf; `false`, wenn es keinen gibt. */
  async toggleFold(): Promise<boolean> {
    if (this.mode !== 'source') return false;
    return (await loadFoldCommands()).toggleFoldAtCursor(this.editorView);
  }

  /** Klappt alle äußersten Abschnitte zu; `false`, wenn es nichts zu falten gibt. */
  async foldAll(): Promise<boolean> {
    if (this.mode !== 'source') return false;
    return (await loadFoldCommands()).foldAllSections(this.editorView);
  }

  /** Klappt alles auf; `false`, wenn nichts zugeklappt war. */
  async unfoldAll(): Promise<boolean> {
    if (this.mode !== 'source') return false;
    return (await loadFoldCommands()).unfoldAllSections(this.editorView);
  }

  /** Schaltet die Aufgabe in einer Zeile um: offen wird erledigt, alles andere wieder offen. */
  private toggleTask(line: number): void {
    const doc = this.editorView.state.doc;
    if (line < 0 || line >= doc.lines || !this.isWritable) return;
    const text = doc.line(line + 1);
    const toggle = taskToggle(text.text);
    if (!toggle) return;
    const from = text.from + toggle.column;
    this.editorView.dispatch({
      changes: { from, to: from + 1, insert: toggle.mark },
      userEvent: 'input.toggle-task',
    });
  }

  private updateModeButton(): void {
    const button = this.modeButton;
    if (!button) return;
    const reading = this.mode === 'preview';
    const label = reading ? t('editor.switchToEditing') : t('editor.switchToReading');
    button.setAttribute('aria-label', label);
    button.title = label;
    const icon = this.renderer?.icons?.createElement(
      button.ownerDocument,
      reading ? 'pencil' : 'book-open',
    );
    button.replaceChildren(...(icon ? [icon] : []));
  }

  /** Stellt den Text des Editors in der Leseansicht dar, falls sie sichtbar ist. */
  private async renderPreview(): Promise<void> {
    const preview = this.preview;
    if (!preview || this.mode !== 'preview') return;
    await preview.set(this.getViewData(), this.currentFile?.path ?? '');
  }

  protected override async onClose(): Promise<void> {
    this.saveFolds();
    try {
      await this.save();
    } finally {
      this.editorView.destroy();
    }
  }

  /** Neuer Editor-Zustand, etwa beim Dateiwechsel; die Eigenschaften folgen. */
  private resetState(text: string): void {
    this.editorView.setState(this.createState(text));
    this.syncProperties();
  }

  private createPropertiesParts(properties: Properties, document: Document): PropertiesParts {
    const icons = this.renderer?.icons ?? null;
    const onChange = (update: FrontmatterUpdate) => void this.applyFrontmatter(update);
    const renderer = this.renderer;
    // Links in Werten öffnen wie in der Leseansicht (Strg oder Mittelklick: neuer Tab).
    const links: PropertyLinks | null = renderer
      ? {
          click: (event) => void renderer.handleClick(event, this.currentFile?.path ?? ''),
          resolves: (linktext) => renderer.resolves(linktext, this.currentFile?.path ?? ''),
        }
      : null;
    const source = new PropertiesEditor({ document, properties, icons, links, onChange });
    const preview = renderer
      ? new PropertiesEditor({ document, properties, icons, links, onChange })
      : null;
    const parts: PropertiesParts = {
      properties,
      source,
      preview,
      block: frontmatterProperties(source.containerEl),
      display: new Compartment(),
    };
    this.disposables.add(
      properties.onChange(() => {
        this.editorView.dispatch({
          effects: parts.display.reconfigure(propertiesDisplay.of(properties.documentDisplay)),
        });
        source.refresh();
        preview?.refresh();
        this.syncProperties();
      }),
    );
    return parts;
  }

  /** Gibt die Frontmatter des Editors an die Eigenschaften-Editoren weiter. */
  private syncProperties(): void {
    const parts = this.propertiesParts;
    if (!parts) return;
    const block = this.editorView.state.field(parts.block.field, false)?.block ?? null;
    const data = block?.data ?? null;
    const readOnly = !this.isWritable;
    parts.source.setReadOnly(readOnly);
    parts.source.setProperties(data);
    const preview = parts.preview;
    if (!preview || !this.preview) return;
    preview.setReadOnly(readOnly);
    preview.setProperties(data);
    const display = parts.properties.documentDisplay;
    preview.containerEl.hidden = display !== 'visible' || data === null;
    // Die Leseansicht zeigt das YAML nur, wenn es als Text gewünscht oder ungültig ist.
    this.preview.containerEl.classList.toggle(
      'mycel-hide-frontmatter',
      display !== 'source' && data !== null,
    );
  }

  private createState(text: string): EditorState {
    try {
      return EditorState.create({
        doc: text,
        extensions: [...this.extensions(), this.registered.of(this.registeredExtensions())],
      });
    } catch (error) {
      // Eine kaputte Erweiterung eines Plugins darf den Editor nicht unbenutzbar machen.
      console.error('Editor-Erweiterungen fehlerhaft; der Editor startet ohne sie:', error);
      return EditorState.create({
        doc: text,
        extensions: [...this.extensions(), this.registered.of([])],
      });
    }
  }

  private registeredExtensions(): Extension[] {
    return this.extensionRegistry?.extensionsFor(this) ?? [];
  }

  /** Übernimmt geänderte Erweiterungen aus der Registry in den laufenden Editor. */
  private reconfigureExtensions(): void {
    try {
      this.editorView.dispatch({
        effects: this.registered.reconfigure(this.registeredExtensions()),
      });
    } catch (error) {
      console.error('Editor-Erweiterungen fehlerhaft; sie bleiben, wie sie waren:', error);
    }
  }

  private extensions(): Extension[] {
    const markdown = mycelMarkdownLanguage();
    return [
      // Die Sprache eines Editors ist die erste im Facet `language`. Plugins wie Templater melden
      // mit `Prec.high` eine eigene an, die im Vorbild auf dessen Markdown-Modus aufsetzt; in
      // Mycel gibt es den nur als leere Hülle, der Editor verlöre jede Formatierung und die Live
      // Preview. Nur die Sprache steht deshalb ganz vorn, ihre Tastenbelegung nicht, damit
      // Kürzel von Plugins weiter vor Enter und Rücktaste der Listen greifen (Bauplan 6.2).
      Prec.highest(markdown.language),
      history(),
      drawSelection(),
      dropCursor(),
      EditorView.lineWrapping,
      keymap.of([
        { key: 'Mod-s', run: () => (void this.save(), true), preventDefault: true },
        // Strg+I gehört „Kursiv“; CodeMirror wählte damit den umgebenden Knoten aus.
        ...defaultKeymap.filter(({ key }) => key !== 'Mod-i'),
        ...historyKeymap,
        ...SEARCH_KEYMAP,
        indentWithTab,
      ]),
      markdown,
      mycelSyntaxHighlighting(),
      livePreview(),
      folding(),
      spellcheck(),
      this.tableExtensions(),
      this.richExtensions(),
      this.calloutExtensions(),
      this.codeBlockExtensions(),
      this.embedExtensions(),
      this.propertiesExtensions(),
      this.linkExtensions(),
      this.suggestRegistry?.extensionFor(this) ?? [],
      this.contextMenu?.extensionFor(this) ?? [],
      EditorView.domEventHandlers({
        mouseover: (event, view) => this.triggerEditorHover(event, view),
      }),
      EditorView.editable.of(this.isWritable),
      EditorView.updateListener.of((update) => {
        const local = update.transactions.some(
          (transaction) => transaction.docChanged && !transaction.annotation(fromDisk),
        );
        if (local) this.scheduleSave();
        if (update.docChanged) void this.renderPreview();
        if (foldsChanged(update)) this.saveFolds();
        const field = this.propertiesParts?.block.field;
        if (field && update.state.field(field, false) !== update.startState.field(field, false)) {
          this.syncProperties();
        }
      }),
    ];
  }

  private tableExtensions(): Extension {
    const renderer = this.renderer;
    if (!renderer) return lazyTableEditor();
    return lazyTableEditor(renderer.icons, {
      renderer,
      sourcePath: () => this.currentFile?.path ?? '',
    });
  }

  private richExtensions(): Extension {
    const libraries = this.renderer?.libraries;
    if (!libraries) return [];
    return richPreview(libraries, (redraw) => {
      const registration = libraries.onRedraw(redraw);
      return () => registration.dispose();
    });
  }

  /** Callouts wie in der Leseansicht; ohne Renderer bleibt der Quelltext stehen. */
  private calloutExtensions(): Extension {
    const renderer = this.renderer;
    if (!renderer) return [];
    return calloutPreview({
      renderer,
      sourcePath: () => this.currentFile?.path ?? '',
      hoverParent: this,
    });
  }

  /** Codeblöcke, die ein Plugin rendert, wie in der Leseansicht; ohne Renderer der Quelltext. */
  private codeBlockExtensions(): Extension {
    const renderer = this.renderer;
    if (!renderer) return [];
    const context: RenderedBlockContext = {
      renderer,
      sourcePath: () => this.currentFile?.path ?? '',
      hoverParent: this,
    };
    return codeBlocks.extension((module) => module.codeBlockPreview(context));
  }

  /**
   * Links öffnen mit einem Klick, sobald sie als Spalte daneben aufgehen (neue Oberfläche).
   * Klassisch setzt ein Klick den Cursor in den Link, wie bisher.
   */
  private linkExtensions(): Extension {
    const renderer = this.renderer;
    if (!renderer) return [];
    return linkClicks({
      renderer,
      sourcePath: () => this.currentFile?.path ?? '',
      enabled: () => {
        const { trailsEnabled, layout } = this.leaf.workspace;
        return trailsEnabled || layout.singlePane;
      },
    });
  }

  /** Bilder und andere Einbettungen wie in der Leseansicht; ohne Renderer bleibt der Quelltext. */
  private embedExtensions(): Extension {
    const renderer = this.renderer;
    if (!renderer) return [];
    return embedPreview({
      renderer,
      sourcePath: () => this.currentFile?.path ?? '',
      hoverParent: this,
    });
  }

  private propertiesExtensions(): Extension {
    const parts = this.propertiesParts;
    if (!parts) return [];
    return [
      parts.display.of(propertiesDisplay.of(parts.properties.documentDisplay)),
      parts.block.extension,
    ];
  }

  /**
   * Meldet Hover über Wiki-Links im Editor an die Seitenvorschau (Bauplan 5, P2). Ob dafür Strg
   * bzw. ⌘ gedrückt sein muss, entscheidet die Vorschau anhand der Quelle.
   */
  private triggerEditorHover(event: MouseEvent, view: EditorView): boolean {
    const hoverLinks = this.renderer?.hoverLinks;
    const target = event.target as Element | null;
    const linkEl = target?.closest?.<HTMLElement>('.cm-hmd-internal-link');
    if (!hoverLinks || !linkEl || !this.currentFile) return false;
    const from = event.relatedTarget as Node | null;
    if (from && linkEl.contains(from)) return false;
    const linktext = internalLinkAt(view.state, view.posAtDOM(linkEl));
    if (linktext) {
      hoverLinks.trigger({
        event,
        source: EDITOR_HOVER_SOURCE,
        hoverParent: this,
        targetEl: linkEl,
        linktext,
        sourcePath: this.currentFile.path,
      });
    }
    return false;
  }

  private async load(file: VaultFile | null): Promise<void> {
    await this.enqueue(async () => {
      const text = file ? normalizeLineEndings(await this.vault.read(file)) : '';
      if (this.currentFile !== file) return;
      this.savedText = text;
      this.saveError = null;
      // Neuer Zustand je Datei, damit Rückgängig nicht in die vorige Datei springt.
      this.resetState(text);
      this.restoreFolds();
    });
    // Außerhalb der Warteschlange: Beim Zeichnen läuft Code von Plugins, der speichern könnte.
    if (this.currentFile === file) await this.renderPreview();
  }

  /**
   * Klappt zu, was beim letzten Mal zu war. Hat sich die Zeilenzahl seither geändert, etwa durch
   * ein anderes Programm, passen die Zeilen nicht mehr, und die Notiz bleibt offen.
   */
  private restoreFolds(): void {
    const file = this.currentFile;
    const info = file ? this.foldStore?.load(file.path) : null;
    if (!info || info.lines !== this.editorView.state.doc.lines) return;
    this.editorView.dispatch({ effects: foldInfoEffects(this.editorView.state, info) });
  }

  /** Merkt sich die Faltung der Notiz; nach Eingaben mit den verschobenen Zeilen. */
  private saveFolds(): void {
    const file = this.currentFile;
    if (file) this.foldStore?.save(file.path, this.getFoldInfo());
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
        if (event.isExternal && this.hasUnsavedChanges()) {
          // Jemand hat die Notiz woanders gelöscht, während hier geschrieben wurde. Das Speichern
          // legt sie wieder an.
          void this.save();
          return;
        }
        this.cancelScheduledSave();
        this.currentFile = null;
        this.leaf.detach();
        return;
      case 'rename':
        // Das Dateiobjekt bleibt dasselbe, nur Pfad und Titel ändern sich; Links gelten relativ
        // zum neuen Pfad.
        this.updateHeader();
        void this.renderPreview();
        return;
      case 'modify':
        if (this.writesInFlight === 0) {
          const file = event.entry;
          this.enqueue(() => this.reloadFromDisk(file)).catch((error: unknown) =>
            console.error(`Neu laden von „${file.path}“ fehlgeschlagen:`, error),
          );
        }
        return;
      case 'create':
        return;
    }
  }

  private async reloadFromDisk(file: VaultFile): Promise<void> {
    if (this.currentFile !== file) return;
    const text = normalizeLineEndings(await this.vault.read(file));
    if (this.currentFile !== file || text === this.savedText) return;
    if (this.hasUnsavedChanges()) {
      // Das nächste Speichern führt beide Fassungen zusammen.
      if (this.saveTimer === null) this.scheduleSave();
      return;
    }
    this.savedText = text;
    this.replaceDocument(this.getViewData(), text, true);
  }

  /**
   * Ersetzt nur die geänderten Stellen, damit Cursor und Scrollposition bleiben. Änderungen
   * von der Festplatte landen nicht im Rückgängig-Verlauf und werden nicht gespeichert.
   */
  private replaceDocument(current: string, next: string, onDisk: boolean): void {
    const changes = textChanges(current, next);
    if (changes.length === 0) return;
    this.editorView.dispatch({
      changes,
      ...(onDisk ? { annotations: [fromDisk.of(true), Transaction.addToHistory.of(false)] } : {}),
    });
  }
}
