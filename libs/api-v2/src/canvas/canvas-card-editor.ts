import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { drawSelection, EditorView, keymap } from '@codemirror/view';
import { livePreview, mycelMarkdownLanguage, mycelSyntaxHighlighting } from '@mycel/markdown';

export interface CardEditorOptions {
  /** Bekommt den Editor als `.markdown-source-view`, wie der große Editor. */
  readonly parentEl: HTMLElement;
  readonly text: string;
  /** Nach jeder Eingabe; so speichert das Canvas auch während des Schreibens. */
  readonly onChange: (text: string) => void;
  /** Escape, Strg+Eingabe oder Verlassen des Felds; `focusCanvas`, wenn per Taste beendet. */
  readonly onDone: (focusCanvas: boolean) => void;
  readonly onSave: () => void;
}

export interface CardEditor {
  readonly view: EditorView;
  /** Entfernt den Editor, ohne `onDone` auszulösen. */
  destroy(): void;
}

/**
 * Editor für eine Textkarte (Bauplan 5, P4: Canvas): derselbe CodeMirror mit Live Preview wie in
 * Notizen, ohne Frontmatter-Editor und ohne die Erweiterungen für Markdown-Views, die eine Datei
 * erwarten.
 */
export function createCardEditor(options: CardEditorOptions): CardEditor {
  const document = options.parentEl.ownerDocument;
  const hostEl = document.createElement('div');
  hostEl.className = 'markdown-source-view mod-cm6 is-live-preview';
  options.parentEl.append(hostEl);
  let closed = false;
  const done = (focusCanvas: boolean) => {
    if (!closed) options.onDone(focusCanvas);
    return true;
  };
  const view = new EditorView({
    parent: hostEl,
    root: document,
    state: EditorState.create({
      doc: options.text,
      selection: { anchor: options.text.length },
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        keymap.of([
          { key: 'Escape', run: () => done(true), preventDefault: true },
          { key: 'Mod-Enter', run: () => done(true), preventDefault: true },
          { key: 'Mod-s', run: () => (options.onSave(), true), preventDefault: true },
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        mycelMarkdownLanguage(),
        mycelSyntaxHighlighting(),
        livePreview(),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) options.onChange(update.state.doc.toString());
        }),
        EditorView.domEventHandlers({
          blur: (_event, current) => {
            // Erst nach dem Ereignis beenden: Der Editor darf sich nicht mitten darin abbauen.
            // Wechselt nur das Fenster den Fokus, bleibt das Feld aktiv und der Editor offen.
            queueMicrotask(() => {
              if (current.dom.ownerDocument.activeElement !== current.contentDOM) done(false);
            });
            return false;
          },
        }),
      ],
    }),
  });
  view.focus();
  return {
    view,
    destroy() {
      if (closed) return;
      closed = true;
      view.destroy();
      hostEl.remove();
    },
  };
}
