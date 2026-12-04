import type { Text } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';
import { Emitter, type CachedMetadata, type Unsubscribe } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { toDisposable, type Disposable } from '../lifecycle/disposable';
import type { Workspace } from '../workspace/workspace';
import type { EditorExtensionRegistry } from './editor-extensions';
import { MarkdownView } from './markdown-view';

export type ActiveEditorEvent =
  /** Ein anderer Editor oder eine andere Datei ist jetzt aktiv, oder keiner mehr. */
  | { readonly type: 'editor' }
  /** Der Text des aktiven Editors hat sich geändert (gebündelt, siehe `documentDelay`). */
  | { readonly type: 'document' }
  /** Cursor oder Auswahl haben sich bewegt, ohne dass sich der Text geändert hat. */
  | { readonly type: 'selection' };

export interface ActiveEditorOptions {
  /** Ruhezeit nach dem Tippen, bevor `document` kommt; Standard 150 ms. */
  readonly documentDelay?: number;
}

/** Ein ausgewählter Bereich, als Offsets im Text. */
export interface EditorRange {
  readonly from: number;
  readonly to: number;
}

const DEFAULT_DOCUMENT_DELAY = 150;

/**
 * Die Notiz, an der gerade gearbeitet wird (Bauplan 5, P4: Gliederung, Wortzähler, Fußnoten): der
 * Markdown-Editor im zuletzt aktiven Inhalts-Tab. Ein Klick in eine Seitenleiste ändert ihn nicht,
 * sonst wäre die Gliederung leer, sobald man sie benutzt.
 *
 * Anders als der Index sieht er den Text, wie er im Editor steht, nicht wie er gespeichert ist:
 * Die Gliederung folgt jeder Eingabe, und Sprünge treffen auch vor dem Speichern die richtige
 * Stelle. Textänderungen kommen gebündelt, damit große Notizen beim Tippen nicht bei jedem
 * Zeichen neu ausgewertet werden.
 */
export class ActiveEditor {
  private current: MarkdownView | null = null;
  private currentPath: string | null = null;
  private readonly events = new Emitter<ActiveEditorEvent>();
  private readonly documentDelay: number;
  private documentTimer: ReturnType<typeof setTimeout> | null = null;
  private cached: { readonly doc: Text; readonly metadata: CachedMetadata } | null = null;
  private readonly registration: Disposable;

  constructor(extensions: EditorExtensionRegistry, options: ActiveEditorOptions = {}) {
    this.documentDelay = options.documentDelay ?? DEFAULT_DOCUMENT_DELAY;
    this.registration = extensions.register((view) =>
      ViewPlugin.define(() => {
        // Neuer Zustand (Datei geladen, von der Festplatte übernommen): wie eine Textänderung.
        // Erst nach dem Aufbau melden; der Editor ist dann fertig und die Datei gesetzt.
        queueMicrotask(() => this.stateReplaced(view));
        return {
          update: (update) => {
            if (view !== this.current) return;
            if (update.docChanged) this.scheduleDocument();
            else if (update.selectionSet) this.events.emit({ type: 'selection' });
          },
        };
      }),
    );
  }

  /** Der aktive Markdown-Editor; `null`, wenn der Inhalts-Tab keine Notiz zeigt. */
  get view(): MarkdownView | null {
    return this.current;
  }

  /** Folgt dem aktiven Tab des Workspace, bis `dispose()` der Rückgabe. */
  connect(workspace: Workspace): Disposable {
    const follow = () => this.follow(workspace);
    const unsubscribe = workspace.on(follow);
    follow();
    return toDisposable(() => {
      unsubscribe();
      this.setCurrent(null);
    });
  }

  on(listener: (event: ActiveEditorEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Text im Editor, leer ohne aktiven Editor. */
  text(): string {
    return this.current?.getViewData() ?? '';
  }

  /** Cursorposition (Kopf der Hauptauswahl); `null` ohne aktiven Editor. */
  cursor(): number | null {
    return this.current?.editorView.state.selection.main.head ?? null;
  }

  /** Nicht leere Auswahlbereiche. */
  selections(): EditorRange[] {
    const ranges = this.current?.editorView.state.selection.ranges ?? [];
    return ranges.filter((range) => !range.empty).map(({ from, to }) => ({ from, to }));
  }

  /** Text aller nicht leeren Auswahlbereiche, durch Zeilenumbrüche getrennt. */
  selectedText(): string {
    const state = this.current?.editorView.state;
    if (!state) return '';
    return state.selection.ranges
      .filter((range) => !range.empty)
      .map((range) => state.sliceDoc(range.from, range.to))
      .join('\n');
  }

  /**
   * Metadaten des Texts im Editor, mit demselben Parser wie der Index; Positionen passen also zum
   * ungespeicherten Text. Je Textstand nur einmal berechnet.
   */
  metadata(): CachedMetadata | null {
    const view = this.current;
    if (!view) return null;
    const doc = view.editorView.state.doc;
    if (this.cached?.doc !== doc) this.cached = { doc, metadata: extractMetadata(doc.toString()) };
    return this.cached.metadata;
  }

  /**
   * Setzt den Cursor an `from`, markiert bis `to` und scrollt dorthin; in der Leseansicht nur
   * scrollen. Gibt den Fokus an den Editor zurück, damit man direkt weiterschreiben kann.
   */
  reveal(from: number, to = from): void {
    const view = this.current;
    if (!view) return;
    view.revealRange(from, to);
    if (view.getMode() === 'source') view.editorView.focus();
  }

  dispose(): void {
    this.registration.dispose();
    this.setCurrent(null);
  }

  private follow(workspace: Workspace): void {
    const view = workspace.getMostRecentContentLeaf()?.view;
    // Ein Editor ohne Datei lädt gerade erst; er zählt, sobald die Datei gesetzt ist.
    this.setCurrent(view instanceof MarkdownView && view.file ? view : null);
  }

  private setCurrent(view: MarkdownView | null): void {
    const path = view?.file?.path ?? null;
    if (view === this.current && path === this.currentPath) return;
    this.current = view;
    this.currentPath = path;
    this.cancelDocument();
    this.events.emit({ type: 'editor' });
  }

  private stateReplaced(view: MarkdownView): void {
    if (view !== this.current) return;
    const path = view.file?.path ?? null;
    if (path !== this.currentPath) {
      this.setCurrent(view);
      return;
    }
    this.cancelDocument();
    this.events.emit({ type: 'document' });
  }

  private scheduleDocument(): void {
    this.cancelDocument();
    this.documentTimer = setTimeout(() => {
      this.documentTimer = null;
      this.events.emit({ type: 'document' });
    }, this.documentDelay);
  }

  private cancelDocument(): void {
    if (this.documentTimer === null) return;
    clearTimeout(this.documentTimer);
    this.documentTimer = null;
  }
}
