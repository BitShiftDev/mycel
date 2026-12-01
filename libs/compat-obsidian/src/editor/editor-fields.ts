import { StateField } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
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
