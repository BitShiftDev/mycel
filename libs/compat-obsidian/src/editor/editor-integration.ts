import { Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DisposableGroup, type Disposable, type Workbench } from '@mycel/api-v2';
import { hasVault, type App } from '../api/app';
import { markdownViewOf } from '../workspace/internal-view';
import { MarkdownView } from '../workspace/markdown-view';
import {
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  livePreviewState,
} from './editor-fields';

/**
 * Hängt in jeden Markdown-Editor, was Plugins dort erwarten (Bauplan 6.2, Stufe 1): die
 * StateFields `editorInfoField`, `editorEditorField` und `editorLivePreviewField`, das ViewPlugin
 * `livePreviewState`, die
 * Workspace-Ereignisse `editor-change` bei jeder Änderung des Texts sowie `editor-paste` und
 * `editor-drop` vor dem Einsetzen bzw. Ablegen und die Vorschlagslisten aus
 * `workspace.editorSuggest.suggests`, gelesen bei jeder Prüfung, weil Plugins das Array ändern.
 */
export function connectMarkdownEditors(app: App, workbench: Workbench): Disposable {
  const group = new DisposableGroup();
  group.add(workbench.editorSuggests.register(() => app.workspace.editorSuggest.providers(app)));
  group.add(editorFieldsFor(app, workbench));
  return group;
}

function editorFieldsFor(app: App, workbench: Workbench): Disposable {
  return workbench.editorExtensions.register((runtime) => {
    const view = () => markdownViewOf(app.workspace.wrapLeaf(runtime.leaf), runtime);
    return [
      editorInfoField.init(view),
      editorEditorField.init(() => runtime.editorView),
      // Mycel bearbeitet immer mit Live Preview; eine reine Quelltextansicht gibt es nicht.
      editorLivePreviewField.init(() => true),
      livePreviewState,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        const info = view();
        app.workspace.trigger('editor-change', info.editor, info);
      }),
      // Vor allen anderen Handlern, auch denen des Editors selbst: Ruft ein Plugin
      // `preventDefault()`, setzt CodeMirror nichts ein und legt nichts ab (so beschreibt es
      // `obsidian.d.ts`). Auto Link Title, Image Converter und Linter hängen daran.
      Prec.highest(
        EditorView.domEventHandlers({
          paste: (event) => triggerEditorEvent(app, 'editor-paste', event, view),
          drop: (event) => triggerEditorEvent(app, 'editor-drop', event, view),
        }),
      ),
    ];
  });
}

/**
 * Meldet `editor-paste` bzw. `editor-drop`. Das Ergebnis `false` lässt CodeMirror weitermachen;
 * hat ein Listener das Ereignis verworfen, übergeht es seine eigenen Handler.
 */
function triggerEditorEvent(
  app: App,
  name: 'editor-paste' | 'editor-drop',
  event: ClipboardEvent | DragEvent,
  view: () => MarkdownView,
): boolean {
  const info = view();
  app.workspace.trigger(name, event, info.editor, info);
  return event.defaultPrevented;
}

/** Die Markdown-View im aktiven Tab, für `workspace.activeEditor`; sonst `null`. */
export function activeMarkdownView(app: App): MarkdownView | null {
  if (!hasVault(app)) return null;
  const view = app.workspace.activeLeaf?.view;
  return view instanceof MarkdownView ? view : null;
}

/**
 * Die Markdown-View im aktiven Tab, wenn sie gerade bearbeitet wird: Ziel für Befehle mit
 * `editorCallback`. In der Leseansicht gibt es nichts zu bearbeiten.
 */
export function activeEditingView(app: App): MarkdownView | null {
  const view = activeMarkdownView(app);
  return view?.getMode() === 'source' ? view : null;
}
