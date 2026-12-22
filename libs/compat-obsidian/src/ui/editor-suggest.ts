import {
  chooseWithTab,
  type EditorSuggestProvider,
  type Instruction,
  MarkdownView as MarkdownRuntime,
} from '@mycel/api-v2';
import type { App } from '../api/app';
import { workbenchOf } from '../api/app-context';
import { sourceOfEditor } from '../editor/codemirror-editor';
import type { Editor, EditorPosition } from '../editor/editor';
import type { TFile } from '../vault/files';
import { markdownViewOf } from '../workspace/internal-view';
import { PopoverSuggest, popoverOf, showPopoverSuggestions } from './popover-suggest';

/** Was eine Vorschlagsliste ausgelöst hat (`EditorSuggestTriggerInfo` in `obsidian.d.ts`). */
export interface EditorSuggestTriggerInfo {
  start: EditorPosition;
  end: EditorPosition;
  query: string;
}

/** Auslöser samt Editor und Datei (`EditorSuggestContext` in `obsidian.d.ts`). */
export interface EditorSuggestContext extends EditorSuggestTriggerInfo {
  editor: Editor;
  file: TFile;
}

/** Zähler je Instanz, damit nur die Antwort zum letzten Auslöser zählt. */
const generations = new WeakMap<EditorSuggest<unknown>, number>();

function nextGeneration(suggest: EditorSuggest<unknown>): number {
  const generation = (generations.get(suggest) ?? 0) + 1;
  generations.set(suggest, generation);
  return generation;
}

/**
 * Schwebende Vorschläge beim Tippen im Editor (Bauplan 6.2, Stufe 1; 17 der Top-100-Plugins).
 *
 * Wann die Liste erscheint, entscheidet die {@link EditorSuggestRegistry} aus API v2: Sie fragt
 * bei jeder Eingabe `onTrigger` aller Listen in `workspace.editorSuggest.suggests`, die erste mit
 * Auslöser gewinnt. Darstellung und Tasten kommen aus {@link PopoverSuggest}; Tab wählt wie
 * Eingabe. Nach einer Auswahl prüft die Registry den Auslöser neu; ersetzt das Plugin den Text,
 * schließt die Liste also von selbst.
 */
export abstract class EditorSuggest<T> extends PopoverSuggest<T> {
  /** Der laufende Auslöser; `null`, solange die Liste nicht laufen soll. */
  context: EditorSuggestContext | null = null;
  /** Höchstzahl der gezeigten Vorschläge; 0 oder weniger heißt unbegrenzt. */
  limit = 100;

  constructor(app: App) {
    super(app);
    chooseWithTab(popoverOf(this));
  }

  setInstructions(instructions: Instruction[]): void {
    popoverOf(this).setInstructions(instructions);
  }

  override close(): void {
    nextGeneration(this as EditorSuggest<unknown>);
    this.context = null;
    super.close();
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): prüft den Auslöser an der Cursorstelle ohne Eingabe und
   * zeigt die Liste, etwa für „Vorschläge zeigen“ in Various Complements. Ohne `openIfClosed` nur,
   * wenn sie schon offen ist. Geht nur in Notizen, nicht in eingebetteten Editoren.
   */
  trigger(editor: Editor, _file: TFile | null, openIfClosed = false): boolean {
    const runtime = sourceOfEditor(editor);
    if (!(runtime instanceof MarkdownRuntime)) return false;
    if (!openIfClosed && this.context === null) return false;
    const provider = editorSuggestProvider(this.app, this as EditorSuggest<unknown>);
    return workbenchOf(this.app).editorSuggests.trigger(provider, runtime);
  }

  abstract onTrigger(
    cursor: EditorPosition,
    editor: Editor,
    file: TFile | null,
  ): EditorSuggestTriggerInfo | null;
  abstract getSuggestions(context: EditorSuggestContext): T[] | Promise<T[]>;
}

/** Der Anbieter je Liste; immer derselbe, damit die Registry die offene Liste wiedererkennt. */
const providers = new WeakMap<EditorSuggest<unknown>, EditorSuggestProvider>();

/**
 * Bildet eine Liste eines Plugins auf die Schnittstelle der Registry ab: Offsets werden zu Zeile
 * und Zeichen, der Editor aus API v2 zur Hülle, die das Plugin kennt.
 */
export function editorSuggestProvider(
  app: App,
  suggest: EditorSuggest<unknown>,
): EditorSuggestProvider {
  const cached = providers.get(suggest);
  if (cached) return cached;
  let pending: EditorSuggestContext | null = null;
  const provider: EditorSuggestProvider = {
    onTrigger(runtime: MarkdownRuntime, cursor: number) {
      const view = markdownViewOf(app.workspace.wrapLeaf(runtime.leaf), runtime);
      const editor = view.editor;
      const info = suggest.onTrigger(editor.offsetToPos(cursor), editor, view.file);
      if (!info) return null;
      // Die Typen versprechen eine Datei; ohne Datei ist der Editor schreibgeschützt.
      pending = { ...info, editor, file: view.file as TFile };
      return {
        from: editor.posToOffset(info.start),
        to: editor.posToOffset(info.end),
        query: info.query,
      };
    },
    open(context, anchor) {
      const pluginContext = pending;
      if (!pluginContext) return;
      suggest.context = pluginContext;
      const generation = nextGeneration(suggest);
      const show = (values: readonly unknown[]) => {
        if (generations.get(suggest) !== generation || suggest.context !== pluginContext) return;
        const limit = suggest.limit;
        popoverOf(suggest).setDocument(context.view.editorView.dom.ownerDocument);
        showPopoverSuggestions(suggest, limit > 0 ? values.slice(0, limit) : values, anchor());
      };
      let values: unknown[] | Promise<unknown[]>;
      try {
        values = suggest.getSuggestions(pluginContext);
      } catch (error) {
        console.error('Vorschläge konnten nicht ermittelt werden:', error);
        values = [];
      }
      if (Array.isArray(values)) {
        show(values);
        return;
      }
      Promise.resolve(values).then(
        (result) => show(Array.isArray(result) ? result : []),
        (error: unknown) => {
          console.error('Vorschläge konnten nicht ermittelt werden:', error);
          show([]);
        },
      );
    },
    close() {
      suggest.close();
    },
    get isOpen() {
      return suggest.context !== null;
    },
    get openScope() {
      return popoverOf(suggest).isOpen ? suggest.scope : null;
    },
  };
  providers.set(suggest, provider);
  return provider;
}

/**
 * `app.workspace.editorSuggest` (inoffiziell, Bauplan 6.2, Stufe 3): Plugins lesen `suggests`,
 * um fremde Listen zu finden, und schieben eigene mit `unshift` nach vorn.
 */
export class EditorSuggests {
  suggests: EditorSuggest<unknown>[] = [];

  /** Wie `Plugin.registerEditorSuggest`, ohne Abmelden beim Entladen. */
  addSuggest(suggest: EditorSuggest<unknown>): void {
    this.suggests.push(suggest);
  }

  /** Schließt eine Liste und nimmt sie heraus (Imdone). */
  removeSuggest(suggest: EditorSuggest<unknown>): void {
    const index = this.suggests.indexOf(suggest);
    if (index < 0) return;
    suggest.close();
    this.suggests.splice(index, 1);
  }

  /** Die Listen als Anbieter der Registry; Fremdes im Array wird übergangen. */
  providers(app: App): EditorSuggestProvider[] {
    return this.suggests
      .filter((suggest) => suggest instanceof EditorSuggest)
      .map((suggest) => editorSuggestProvider(app, suggest));
  }
}
