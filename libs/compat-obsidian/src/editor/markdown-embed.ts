import type { App } from '../api/app';
import { Component } from '../api/component';
import { MarkdownRenderer } from '../api/markdown';
import type { TFile } from '../vault/files';
import type { Editor } from './editor';
import type { MarkdownFileInfo } from './editor-fields';
import { EmbeddedMarkdownEditor } from './embedded-editor';

/** Was eine Einbettung über ihre Umgebung erfährt. */
export interface EmbedContext {
  readonly app: App;
  readonly containerEl: HTMLElement;
}

/**
 * Der Editor einer Einbettung. Eigene Klasse über {@link EmbeddedMarkdownEditor}, weil Kanban und
 * Thino die Basisklasse als „Klasse über der Klasse von `editMode`“ suchen.
 */
class EmbedEditMode extends EmbeddedMarkdownEditor {}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): die Einbettung einer Notiz, wie
 * `app.embedRegistry.embedByExtension.md` sie erzeugt. Sie zeigt die Notiz gerendert oder, wenn
 * `editable` gesetzt ist, in einem kleinen Editor. Änderungen darin speichert Mycel nicht von
 * selbst; wer die Einbettung erzeugt, liest den Text aus `editMode`.
 */
export class MarkdownEmbed extends Component implements MarkdownFileInfo {
  readonly app: App;
  readonly containerEl: HTMLElement;
  editable = false;
  editMode: EmbeddedMarkdownEditor | null = null;
  hoverPopover: unknown = null;
  #text = '';

  constructor(
    context: EmbedContext,
    readonly file: TFile | null,
    readonly subpath: string,
  ) {
    super();
    this.app = context.app;
    this.containerEl = context.containerEl;
  }

  get editor(): Editor | undefined {
    return this.editMode?.editor;
  }

  get text(): string {
    return this.editMode?.get() ?? this.#text;
  }

  set(data: string): void {
    this.#text = data;
    this.editMode?.set(data, true);
  }

  showEditor(): void {
    if (!this.editable || this.editMode) return;
    const text = this.#text;
    this.containerEl.replaceChildren();
    this.editMode = this.addChild(new EmbedEditMode(this.app, this.containerEl, this));
    this.editMode.set(text, true);
  }

  /** Liest die Datei und zeigt sie, gerendert oder im offenen Editor. */
  async loadFile(): Promise<void> {
    if (!this.file) return;
    this.set(await this.app.vault.cachedRead(this.file));
    if (this.editMode) return;
    this.containerEl.replaceChildren();
    await MarkdownRenderer.render(this.app, this.#text, this.containerEl, this.file.path, this);
  }
}

/** Der Eintrag `md` der Einbettungen. */
export function createMarkdownEmbed(
  context: EmbedContext,
  file: TFile | null,
  subpath?: string,
): MarkdownEmbed {
  return new MarkdownEmbed(context, file, subpath ?? '');
}
