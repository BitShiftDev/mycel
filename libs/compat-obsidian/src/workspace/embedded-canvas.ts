import { embeddedPdfViewer, extractMetadata, resolveSubpath } from '@mycel/api-v2';
import type { App } from '../api/app';
import { Component } from '../api/component';
import { MarkdownRenderer } from '../api/markdown';
import type { TFile } from '../vault/files';
import { pdfViewerHandle, type PdfViewerHandle } from './pdf-view';

/** Was `createFileNode` bekommt; Position und Speichern spielen ohne Canvas keine Rolle. */
export interface FileNodeOptions {
  readonly file: TFile;
  readonly subpath?: string;
}

/** Der Teil einer Notiz, den eine Karte zeigt: `heading` und `text` stehen darin hintereinander. */
interface Excerpt {
  /** Zeile der Überschrift samt Umbruch; leer, wenn die Karte keinen Abschnitt zeigt. */
  readonly heading: string;
  readonly text: string;
}

const EMPTY: Excerpt = { heading: '', text: '' };

function excerptOf(data: string, subpath: string): Excerpt {
  if (subpath === '') return { heading: '', text: data };
  const target = resolveSubpath(extractMetadata(data), subpath);
  if (!target) return EMPTY;
  const section = data.slice(target.start.offset, target.end?.offset);
  if (target.type !== 'heading') return { heading: '', text: section };
  const heading = /^.*(?:\r?\n|$)/.exec(section)?.[0] ?? '';
  return { heading, text: section.slice(heading.length) };
}

/**
 * Das Innenleben einer Karte (`node.child`), auf das Plugins zugreifen; ohne Editor. Excalidraw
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
  showPreview(): void;
}

/**
 * Eine Dateikarte außerhalb eines Canvas: zeigt die eingebettete Datei in der Leseansicht und folgt
 * ihren Änderungen. Bearbeiten lässt sie sich noch nicht.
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
  #shown: Excerpt = EMPTY;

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
    this.#file = this.#app.vault.getFileByPath(path) ?? this.#file;
    this.#subpath = subpath;
  }

  render(): void {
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
        if (this.#rendered === component) this.#unwrapNote();
      })
      .catch((error: unknown) => console.error(`„${path}“ ließ sich nicht darstellen:`, error));
  }

  isEditable(): boolean {
    return false;
  }

  startEditing(): void {}

  detach(): void {
    this.#rendered?.unload();
    this.#rendered = null;
    this.containerEl.remove();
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
      showPreview: () => undefined,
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
    const report = (error: unknown) =>
      console.error(`„${file.path}“ ließ sich nicht lesen:`, error);
    read()
      .then(() => {
        if (this.#rendered === component) this.#shown = excerptOf(this.#data, this.#subpath);
      })
      .catch(report);
    component.registerEvent(
      vault.on('modify', (changed: unknown) => {
        if (changed === file) read().catch(report);
      }),
    );
    // Erst wenn der Index die Änderung kennt: Danach richtet sich, welcher Abschnitt erscheint.
    component.registerEvent(
      metadataCache.on('changed', (changed: unknown, data: unknown) => {
        if (changed !== file || typeof data !== 'string') return;
        this.#data = data;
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
