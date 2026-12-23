import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { markdownEditingExtensions } from '@mycel/api-v2';
import type { App } from '../api/app';
import { workbenchOf } from '../api/app-context';
import { Component } from '../api/component';
import { createElement } from '../dom/create-element';
import { CodeMirrorEditor } from './codemirror-editor';
import type { Editor } from './editor';
import {
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  type MarkdownFileInfo,
} from './editor-fields';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): ein Markdown-Editor in beliebigem DOM. `obsidian.d.ts`
 * kennt die Klasse nicht; Kanban und Thino holen sie sich über `app.embedRegistry` und leiten
 * davon ihre Eingabefelder ab. Sie überschreiben dabei {@link buildLocalExtensions},
 * {@link onUpdate} und {@link updateBottomPadding}, deshalb laufen diese drei über die Instanz.
 *
 * Der Editor entsteht schon im Konstruktor, weil Plugins `cm` direkt danach benutzen;
 * `buildLocalExtensions` läuft also, bevor die Unterklasse ihre eigenen Felder gesetzt hat. Braucht
 * sie die (TaskNotes liest `this.options`), gelten bis zum ersten {@link set} nur Mycels
 * Erweiterungen; danach baut der Editor sich mit denen der Unterklasse neu auf.
 * Editor-Erweiterungen aus `registerEditorExtension` gelten hier nicht, weil sie eine
 * `MarkdownView` erwarten.
 */
export class EmbeddedMarkdownEditor extends Component {
  readonly app: App;
  readonly containerEl: HTMLElement;
  readonly editorEl: HTMLElement;
  readonly owner: MarkdownFileInfo;
  readonly cm: EditorView;
  readonly editor: Editor;
  /** Quelltext statt Live-Vorschau; Mycel kennt nur die Live-Vorschau. */
  sourceMode = false;
  readonly #release: () => void;
  #incomplete = false;

  constructor(app: App, containerEl: HTMLElement, owner: MarkdownFileInfo) {
    super();
    this.app = app;
    this.containerEl = containerEl;
    this.owner = owner;
    const document = containerEl.ownerDocument;
    this.editorEl = createElement(document, 'div', {
      cls: 'markdown-source-view cm-s-obsidian mod-cm6 is-live-preview',
      parent: containerEl,
    });
    this.cm = new EditorView({ parent: this.editorEl, root: document });
    this.editor = new CodeMirrorEditor({ editorView: this.cm }, this);
    try {
      this.cm.setState(this.#createState(''));
    } catch {
      this.#incomplete = true;
      const extensions = EmbeddedMarkdownEditor.prototype.buildLocalExtensions.call(this);
      this.cm.setState(EditorState.create({ extensions }));
    }
    let released = false;
    this.#release = () => {
      if (released) return;
      released = true;
      this.cm.destroy();
      this.editorEl.remove();
    };
    // Nicht über `destroy`: Unterklassen überschreiben es und rufen darin selbst `unload` auf.
    this.register(this.#release);
  }

  /** Räumt den Editor ab, auch ohne `unload`; mehrfach aufrufen schadet nicht (TaskNotes). */
  destroy(): void {
    this.#release();
  }

  /** Die CodeMirror-View, in die gerade getippt wird; hier immer {@link cm}. */
  get activeCM(): EditorView {
    return this.cm;
  }

  /** Die Erweiterungen des Editors; Unterklassen hängen eigene an die Liste. */
  buildLocalExtensions(): Extension[] {
    return [
      ...markdownEditingExtensions(workbenchOf(this.app).icons),
      editorInfoField.init(() => this.owner),
      editorEditorField.init(() => this.cm),
      editorLivePreviewField.init(() => true),
      EditorView.updateListener.of((update) => this.onUpdate(update, update.docChanged)),
    ];
  }

  /** Erweiterungen, die eine Unterklasse zusätzlich beisteuert (Thino). */
  getDynamicExtensions(): Extension[] {
    return [];
  }

  /** Den Quelltext-Modus gibt es in Mycel nicht; der Editor bleibt in der Live-Vorschau. */
  toggleSource(): void {}

  /** Nach jeder Änderung an Text oder Auswahl. */
  onUpdate(_update: ViewUpdate, changed: boolean): void {
    if (changed) this.app.workspace.trigger('editor-change', this.editor, this.owner);
  }

  /** Platz unter der letzten Zeile; kleine Editoren brauchen keinen. */
  updateBottomPadding(): void {}

  get(): string {
    return this.cm.state.doc.toString();
  }

  /** Ersetzt den Text; `clear` verwirft auch den Rückgängig-Verlauf. */
  set(data: string, clear = false): void {
    if (clear || this.#incomplete) {
      this.cm.setState(this.#createState(data));
      this.#incomplete = false;
      return;
    }
    this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: data } });
  }

  focus(): void {
    this.cm.focus();
  }

  #createState(text: string): EditorState {
    return EditorState.create({
      doc: text,
      extensions: [this.buildLocalExtensions(), this.getDynamicExtensions()],
    });
  }
}
