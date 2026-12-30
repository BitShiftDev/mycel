import { StateField } from '@codemirror/state';
import { ViewPlugin, type EditorView, type PluginValue } from '@codemirror/view';
import type { App } from '../api/app';
import type { TFile } from '../vault/files';
import type { Editor } from './editor';

/** Datei und Editor zu einem Markdown-Editor (`MarkdownFileInfo` in `obsidian.d.ts`). */
export interface MarkdownFileInfo {
  app: App;
  readonly file: TFile | null;
  editor?: Editor;
  hoverPopover?: unknown;
}

/**
 * Die StateFields, mit denen Editor-Erweiterungen von Plugins ihren Editor erkennen (Bauplan 6.2,
 * Stufe 1). Mycel setzt sie in jedem Markdown-Editor mit `init`; der Standardwert gilt nur, wenn
 * ein Plugin ein Feld in einen eigenen Editor hängt.
 */
export const editorInfoField = StateField.define<MarkdownFileInfo>({
  // Ohne Markdown-View dahinter gibt es keine App; die Felder fehlen dann bewusst.
  create: () => ({ file: null }) as unknown as MarkdownFileInfo,
  update: (value) => value,
});

/** Veraltet: dasselbe Feld wie {@link editorInfoField}, wie die Typen es beschreiben. */
export const editorViewField = editorInfoField;

/** Ob Live Preview aktiv ist; im Editor von Mycel immer, eine reine Quelltextansicht gibt es nicht. */
export const editorLivePreviewField = StateField.define<boolean>({
  create: () => false,
  update: (value) => value,
});

/** Die CodeMirror-View des Editors. */
export const editorEditorField = StateField.define<EditorView>({
  // Werfen würde den fremden Editor ganz verhindern; ohne View bleibt das Feld leer.
  create: () => undefined as unknown as EditorView,
  update: (value) => value,
});

/** Was {@link livePreviewState} speichert (`LivePreviewStateType` in `obsidian.d.ts`). */
export interface LivePreviewStateType {
  /** Ob die linke Maustaste im Editor gerade gedrückt ist, etwa beim Markieren durch Ziehen. */
  mousedown: boolean;
}

class LivePreviewState implements LivePreviewStateType, PluginValue {
  mousedown = false;
  readonly #document: Document;
  readonly #onMouseUp = () => {
    if (!this.mousedown) return;
    this.mousedown = false;
    // Erweiterungen wie Latex Suite blenden beim Ziehen nichts um; danach sollen sie neu zeichnen.
    queueMicrotask(() => {
      if (!this.#destroyed) this.view.dispatch({});
    });
  };
  #destroyed = false;

  constructor(readonly view: EditorView) {
    this.#document = view.dom.ownerDocument;
    // Losgelassen wird oft außerhalb des Editors; deshalb am Dokument, vor allen anderen.
    this.#document.addEventListener('mouseup', this.#onMouseUp, true);
  }

  destroy(): void {
    this.#destroyed = true;
    this.#document.removeEventListener('mouseup', this.#onMouseUp, true);
  }
}

/**
 * ViewPlugin, über das Editor-Erweiterungen erfahren, ob gerade mit der Maus markiert wird
 * (`livePreviewState`): `view.plugin(livePreviewState)?.mousedown`. Steckt in jedem
 * Markdown-Editor von Mycel.
 */
export const livePreviewState = ViewPlugin.fromClass(LivePreviewState, {
  eventHandlers: {
    mousedown(event) {
      // Nach einem Tipp setzt der Browser den Cursor selbst und erst danach. Ein Zeichnen dazwischen
      // stellte die alte Auswahl wieder her; markiert wird mit dem Finger ohnehin anders.
      const { sourceCapabilities } = event as {
        sourceCapabilities?: { firesTouchEvents: boolean };
      };
      if (event.button === 0 && !sourceCapabilities?.firesTouchEvents) this.mousedown = true;
    },
  },
});
