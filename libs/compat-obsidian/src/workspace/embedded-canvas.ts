import { embeddedPdfViewer, normalizeLineEndings } from '@mycel/api-v2';
import type { App } from '../api/app';
import { Component } from '../api/component';
import { MarkdownRenderer } from '../api/markdown';
import type { Editor } from '../editor/editor';
import type { TFile } from '../vault/files';
import { NoteCardEditor } from './note-card-editor';
import { EMPTY_EXCERPT, excerptOf, type Excerpt } from './note-excerpt';
import { pdfViewerHandle, type PdfViewerHandle } from './pdf-view';

/** So lange wartet eine Karte nach dem Speichern höchstens auf den Index. */
const INDEX_WAIT_MS = 1000;

function reportUnreadable(file: TFile, error: unknown): void {
  console.error(`„${file.path}“ ließ sich nicht lesen:`, error);
}

/** Was `createFileNode` bekommt; Position und Speichern spielen ohne Canvas keine Rolle. */
export interface FileNodeOptions {
  readonly file: TFile;
  readonly subpath?: string;
}

/**
 * Das Innenleben einer Karte (`node.child`), auf das Plugins zugreifen. Excalidraw
 * macht aus einer Karte, die einen Abschnitt der Zeichnung selbst zeigt, eine eigene Notiz und
 * vergleicht dafür `file`, `lastSavedData` und den Text des Abschnitts.
 */
export interface EmbeddedFileChild {
  readonly containerEl: HTMLElement;
  readonly file: TFile;
  readonly subpath: string;
  /** Text der ganzen Datei, wie er auf der Festplatte steht; bei anderen Dateien leer. */
  readonly lastSavedData: string;
  readonly heading: string;
  readonly text: string;
  /** Nur bei PDFs: der Viewer mit der gezeigten Seite. */
  readonly viewer: PdfViewerHandle | undefined;
  /** Solange jemand die Karte bearbeitet: der Editor mit dem gezeigten Text. */
  readonly editor: Editor | undefined;
  /** Speichert und zeigt wieder die Leseansicht. */
  showPreview(): void;
}

/**
 * Eine Dateikarte außerhalb eines Canvas: zeigt die eingebettete Datei in der Leseansicht und folgt
 * ihren Änderungen. Notizen lassen sich darin bearbeiten ({@link startEditing}).
 *
 * `containerEl` ist der Rahmen der Karte (`.canvas-node-container`): Excalidraw hängt ihn in ein
 * eigenes Element mit der Klasse `canvas-node`, das Größe und Farben vorgibt.
 */
export class EmbeddedFileNode {
  readonly containerEl: HTMLElement;
  readonly contentEl: HTMLElement;
  isEditing = false;
  readonly child: EmbeddedFileChild;
  readonly #app: App;
  #file: TFile;
  #subpath: string;
  #data = '';
  #rendered: Component | null = null;
  /** Der Ausschnitt, der gerade zu sehen ist; Änderungen daneben zeichnen nicht neu. */
  #shown: Excerpt = EMPTY_EXCERPT;
  /** Der Text, den der Index zuletzt gesehen hat; erst danach stimmen seine Abschnitte. */
  #indexed: string | null = null;
  #onIndexed: (() => void) | null = null;
  #editing: NoteCardEditor | null = null;
  /** Zählt Anfang und Ende des Bearbeitens, damit ein überholtes Öffnen nichts mehr tut. */
  #edits = 0;

  constructor(app: App, document: Document, options: FileNodeOptions) {
    this.#app = app;
    this.#file = options.file;
    this.#subpath = options.subpath ?? '';
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'canvas-node-container';
    this.contentEl = this.containerEl.appendChild(document.createElement('div'));
    this.contentEl.className = 'canvas-node-content markdown-embed';
    this.child = this.#createChild();
  }

  /** Datei hinter der Karte, auch nach dem Umbenennen. */
  get file(): TFile {
    return this.#file;
  }

  setFilePath(path: string, subpath = ''): void {
    this.#stopEditing();
    this.#file = this.#app.vault.getFileByPath(path) ?? this.#file;
    this.#subpath = subpath;
    this.#indexed = null;
  }

  /** Zeichnet die Leseansicht; solange jemand die Karte bearbeitet, erst danach. */
  render(): void {
    if (this.#editing) return;
    this.#rendered?.unload();
    const component = new Component();
    component.load();
    this.#rendered = component;
    if (this.#isNote) this.#follow(component);
    this.contentEl.replaceChildren();
    this.contentEl.classList.toggle('mod-pdf', this.#isPdf);
    // Als Einbettung gerendert, damit Abschnitte, Bilder und PDFs wie in der Leseansicht erscheinen.
    const { path } = this.#file;
    const embed = `![[${path}${this.#subpath}]]`;
    MarkdownRenderer.render(this.#app, embed, this.contentEl, '', component)
      .then(() => {
        if (this.#rendered === component && !this.#editing) this.#unwrapNote();
      })
      .catch((error: unknown) => console.error(`„${path}“ ließ sich nicht darstellen:`, error));
  }

  isEditable(): boolean {
    return this.#isNote;
  }

  /** Öffnet den Editor; `child.editor` gibt es, sobald der Text gelesen ist. */
  startEditing(): void {
    if (!this.isEditable()) return;
    this.isEditing = true;
    const edit = ++this.#edits;
    if (this.#editing) {
      this.#editing.focus();
      return;
    }
    const file = this.#file;
    this.#app.vault
      .cachedRead(file)
      .then((data) => {
        if (edit !== this.#edits) return;
        this.#data = data;
        this.#editing = NoteCardEditor.open(this.#app, this.contentEl, file, this.#subpath, data);
        this.#editing?.focus();
      })
      .catch((error: unknown) => reportUnreadable(file, error));
  }

  detach(): void {
    this.#edits++;
    const editing = this.#editing;
    this.#editing = null;
    if (editing) void editing.save().then(() => editing.destroy());
    this.#rendered?.unload();
    this.#rendered = null;
    this.containerEl.remove();
  }

  /** Speichert und zeichnet dann neu. Scheitert das Speichern, bleibt der Editor mit dem Text. */
  #stopEditing(): void {
    const edit = ++this.#edits;
    this.isEditing = false;
    const editing = this.#editing;
    if (!editing) return;
    editing
      .save()
      .then(async (saved) => {
        if (!saved || edit !== this.#edits) return;
        await this.#whenIndexed(editing.savedData);
        if (edit !== this.#edits) return;
        this.#editing = null;
        editing.destroy();
        this.render();
      })
      .catch((error: unknown) => reportUnreadable(this.#file, error));
  }

  /** Wartet, bis der Index den gespeicherten Text kennt; sonst zeigte die Karte den alten. */
  #whenIndexed(data: string): Promise<void> {
    if (this.#indexed === data) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.#onIndexed = null;
        resolve();
      };
      const timer = setTimeout(done, INDEX_WAIT_MS);
      this.#onIndexed = () => {
        if (this.#indexed === data) done();
      };
    });
  }

  get #isNote(): boolean {
    return this.#file.extension.toLowerCase() === 'md';
  }

  get #isPdf(): boolean {
    return this.#file.extension.toLowerCase() === 'pdf';
  }

  /**
   * Die Karte ist selbst die Einbettung: Der Inhalt der Notiz hängt direkt in ihr, ohne den Absatz
   * und den Rand einer Einbettung im Fließtext. So füllt er den Rahmen und scrollt darin.
   */
  #unwrapNote(): void {
    const content = this.contentEl.querySelector('.markdown-embed > .markdown-embed-content');
    if (content) this.contentEl.replaceChildren(content);
  }

  #createChild(): EmbeddedFileChild {
    const node = this;
    const viewer = pdfViewerHandle(() => embeddedPdfViewer(node.contentEl));
    return {
      containerEl: node.contentEl,
      get file() {
        return node.#file;
      },
      get subpath() {
        return node.#subpath;
      },
      get lastSavedData() {
        return node.#data;
      },
      get heading() {
        return excerptOf(node.#data, node.#subpath).heading;
      },
      get text() {
        return excerptOf(node.#data, node.#subpath).text;
      },
      get viewer() {
        return node.#isPdf ? viewer : undefined;
      },
      get editor() {
        return node.#editing?.editor;
      },
      showPreview: () => node.#stopEditing(),
    };
  }

  /** Liest den Text der Notiz mit und zeichnet neu, wenn sich der gezeigte Teil ändert. */
  #follow(component: Component): void {
    const { vault, metadataCache } = this.#app;
    const file = this.#file;
    const read = async () => {
      const data = await vault.cachedRead(file);
      if (this.#rendered === component) this.#data = data;
    };
    read()
      .then(() => {
        if (this.#rendered !== component) return;
        this.#shown = excerptOf(this.#data, this.#subpath);
        this.#indexed ??= normalizeLineEndings(this.#data);
      })
      .catch((error: unknown) => reportUnreadable(file, error));
    component.registerEvent(
      vault.on('modify', (changed: unknown) => {
        if (changed !== file) return;
        this.#editing?.follow();
        read().catch((error: unknown) => reportUnreadable(file, error));
      }),
    );
    // Erst wenn der Index die Änderung kennt: Danach richtet sich, welcher Abschnitt erscheint.
    component.registerEvent(
      metadataCache.on('changed', (changed: unknown, data: unknown) => {
        if (changed !== file || typeof data !== 'string') return;
        this.#data = data;
        this.#indexed = normalizeLineEndings(data);
        this.#onIndexed?.();
        const { heading, text } = excerptOf(data, this.#subpath);
        if (heading !== this.#shown.heading || text !== this.#shown.text) this.render();
      }),
    );
  }
}

/** Der Teil eines Canvas, den Plugins nutzen, um Dateien bei sich einzubetten. */
export interface EmbeddedCanvas {
  createFileNode(options: FileNodeOptions): EmbeddedFileNode;
  removeNode(node: EmbeddedFileNode): void;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.internalPlugins.plugins.canvas.views.canvas(leaf)`.
 * Excalidraw baut sich damit ein unsichtbares Canvas, um Notizen in Zeichnungen einzubetten. Mehr
 * vom Canvas dahinter gibt es für Plugins noch nicht.
 */
export function createEmbeddedCanvas(app: App, document: Document): { canvas: EmbeddedCanvas } {
  return {
    canvas: {
      createFileNode: (options) => new EmbeddedFileNode(app, document, options),
      removeNode: (node) => node.detach(),
    },
  };
}
