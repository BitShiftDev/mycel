import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { markdownEditingExtensions } from '@mycel/api-v2';
import type { App } from '../api/app';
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
 * `buildLocalExtensions` läuft also, bevor die Unterklasse ihre eigenen Felder gesetzt hat.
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
    this.editor = new CodeMirrorEditor({ editorView: this.cm });
    this.cm.setState(this.#createState(''));
    this.register(() => {
      this.cm.destroy();
      this.editorEl.remove();
    });
  }

  /** Die CodeMirror-View, in die gerade getippt wird; hier immer {@link cm}. */
  get activeCM(): EditorView {
    return this.cm;
  }

  /** Die Erweiterungen des Editors; Unterklassen hängen eigene an die Liste. */
  buildLocalExtensions(): Extension[] {
    return [
      ...markdownEditingExtensions(),
      editorInfoField.init(() => this.owner),
      editorEditorField.init(() => this.cm),
      editorLivePreviewField.init(() => true),
      EditorView.updateListener.of((update) => this.onUpdate(update, update.docChanged)),
    ];
  }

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
    if (clear) {
      this.cm.setState(this.#createState(data));
      return;
    }
    this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: data } });
  }

  focus(): void {
    this.cm.focus();
  }

  #createState(text: string): EditorState {
    return EditorState.create({ doc: text, extensions: this.buildLocalExtensions() });
  }
}
