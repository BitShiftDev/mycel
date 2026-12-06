import type { App } from '../api/app';
import { Component } from '../api/component';
import { MarkdownRenderer } from '../api/markdown';
import type { TFile } from '../vault/files';

/** Was `createFileNode` bekommt; Position und Speichern spielen ohne Canvas keine Rolle. */
export interface FileNodeOptions {
  readonly file: TFile;
  readonly subpath?: string;
}

/**
 * Eine Dateikarte außerhalb eines Canvas: zeigt die eingebettete Datei in der Leseansicht. Das DOM
 * trägt die Strukturklassen einer Karte, weil das Plugin es in seine eigene Ansicht hängt und
 * gestaltet. Bearbeiten lässt sie sich noch nicht.
 */
export class EmbeddedFileNode {
  readonly containerEl: HTMLElement;
  readonly contentEl: HTMLElement;
  isEditing = false;
  /** Das Innenleben der Karte, auf das Plugins zugreifen; ohne Editor. */
  readonly child: { readonly containerEl: HTMLElement; showPreview(): void };
  readonly #app: App;
  #path: string;
  #subpath: string;
  #rendered: Component | null = null;

  constructor(app: App, document: Document, options: FileNodeOptions) {
    this.#app = app;
    this.#path = options.file.path;
    this.#subpath = options.subpath ?? '';
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'canvas-node';
    const frame = this.containerEl.appendChild(document.createElement('div'));
    frame.className = 'canvas-node-container';
    this.contentEl = frame.appendChild(document.createElement('div'));
    this.contentEl.className = 'canvas-node-content markdown-embed';
    this.child = { containerEl: this.contentEl, showPreview: () => undefined };
  }

  setFilePath(path: string, subpath = ''): void {
    this.#path = path;
    this.#subpath = subpath;
  }

  render(): void {
    this.#rendered?.unload();
    const component = new Component();
    component.load();
    this.#rendered = component;
    this.contentEl.replaceChildren();
    // Als Einbettung gerendert, damit Abschnitte, Bilder und PDFs wie in der Leseansicht erscheinen.
    const embed = `![[${this.#path}${this.#subpath}]]`;
    MarkdownRenderer.render(this.#app, embed, this.contentEl, '', component).catch(
      (error: unknown) => console.error(`„${this.#path}“ ließ sich nicht darstellen:`, error),
    );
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
