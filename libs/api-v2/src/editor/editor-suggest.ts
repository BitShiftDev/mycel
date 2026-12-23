import { Prec, type Extension, type Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, type PluginValue, type ViewUpdate } from '@codemirror/view';
import type { Keymap } from '../keymap/keymap';
import type { Scope } from '../keymap/scope';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { AnchorRect } from '../suggest/suggest-popover';
import { SuggestPopover } from '../suggest/suggest-popover';
import type { Instruction } from '../suggest/suggest-prompt';
import { cellFieldOf } from './cell-field';
import type { MarkdownView } from './markdown-view';

/** Was eine Vorschlagsliste ausgelöst hat: der Text von `from` bis `to` (Offsets im Dokument). */
export interface EditorSuggestTrigger {
  /** Anfang des auslösenden Texts; dort erscheint die Liste. */
  readonly from: number;
  readonly to: number;
  /** Suchtext für die Vorschläge, meist der Text zwischen Auslöser und Cursor. */
  readonly query: string;
}

/** Ein Auslöser samt Editor, für den eine Liste gerade offen ist. */
export interface EditorSuggestContext extends EditorSuggestTrigger {
  readonly view: MarkdownView;
}

/**
 * Eine schwebende Vorschlagsliste im Editor, wie sie die {@link EditorSuggestRegistry} steuert.
 * Eigene Funktionen leiten von {@link EditorSuggest} ab; die Kompatibilitätsschicht bildet
 * `EditorSuggest` aus `obsidian.d.ts` auf diese Schnittstelle ab.
 */
export interface EditorSuggestProvider {
  /**
   * Prüft an der Cursorstelle, ob die Liste erscheinen soll; läuft bei jedem Tastendruck, muss
   * also schnell sein. `null` heißt: nicht auslösen.
   */
  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null;
  /** Zeigt oder aktualisiert die Liste; `anchor` liefert die Bildschirmposition von `from`. */
  open(context: EditorSuggestContext, anchor: () => AnchorRect): void;
  close(): void;
  /**
   * Ob die Liste auch in Tabellenzellen erscheint. Was sie einfügt, muss in eine Zelle passen, und
   * sie muss es mit `userEvent: 'input.complete'` tun; ohne Angabe bleibt sie im Text.
   */
  readonly worksInCells?: boolean;
  /** Ob die Liste läuft, auch während ihre Vorschläge noch geladen werden. */
  readonly isOpen: boolean;
  /** Tastenbereich der sichtbaren Liste; `null`, solange nichts zu sehen ist. */
  readonly openScope: Scope | null;
}

/**
 * Ein Anbieter oder eine Funktion, die bei jeder Prüfung die aktuelle Liste liefert: So kann die
 * Kompatibilitätsschicht `workspace.editorSuggest.suggests` anmelden, das Plugins direkt ändern.
 */
export type EditorSuggestSource = EditorSuggestProvider | (() => Iterable<EditorSuggestProvider>);

interface ActiveSuggest {
  readonly provider: EditorSuggestProvider;
  readonly view: MarkdownView;
}

/**
 * Schwebende Vorschläge im Markdown-Editor (Bauplan 5, P2: Slash-Befehle; Bauplan 6.2, Stufe 1:
 * `EditorSuggest`).
 *
 * Bei jeder Eingabe fragt die Registry die Anbieter in Anmeldereihenfolge, ob sie an der
 * Cursorstelle auslösen; der erste gewinnt. Eine offene Liste behält Vorrang, solange ihr
 * Auslöser gilt, und wird auch bei Cursorbewegungen und fremden Änderungen neu geprüft. Neu öffnen
 * nur Tippen und Löschen, damit eingefügter Text einer Auswahl die Liste nicht wieder aufmacht.
 *
 * Tasten: Solange eine Liste sichtbar ist, bekommt ihr Bereich jeden Tastendruck im Editor vor
 * CodeMirror ({@link Keymap.handleScopeKey}); Pfeile, Eingabe, Tab und Escape gehören so der
 * Liste, alles andere tippt weiter in den Text.
 */
export class EditorSuggestRegistry {
  private readonly sources: EditorSuggestSource[] = [];
  private active: ActiveSuggest | null = null;

  constructor(private readonly keymap: Keymap) {}

  /** Meldet einen Anbieter an; `dispose()` meldet ihn ab und schließt seine Liste. */
  register(source: EditorSuggestSource): Disposable {
    this.sources.push(source);
    return toDisposable(() => {
      const index = this.sources.indexOf(source);
      if (index < 0) return;
      this.sources.splice(index, 1);
      const active = this.active;
      if (active && !this.providers().includes(active.provider)) {
        this.active = null;
        active.provider.close();
      }
    });
  }

  /** Alle Anbieter in der Reihenfolge, in der sie gefragt werden. */
  providers(): EditorSuggestProvider[] {
    return this.sources.flatMap((source) => {
      if (typeof source !== 'function') return [source];
      try {
        return [...source()];
      } catch (error) {
        console.error('Vorschlagslisten konnten nicht gelesen werden:', error);
        return [];
      }
    });
  }

  /** Die offene Liste; `null`, wenn keine läuft. */
  get activeProvider(): EditorSuggestProvider | null {
    return this.active?.provider.isOpen ? this.active.provider : null;
  }

  /** Schließt die offene Liste, mit `view` nur, wenn sie in diesem Editor läuft. */
  close(view?: MarkdownView): void {
    const active = this.active;
    if (!active || (view && active.view !== view)) return;
    this.active = null;
    active.provider.close();
  }

  /**
   * Prüft an der Cursorstelle, ob eine Liste öffnet, bleibt oder schließt. Mit `typed` dürfen alle
   * Anbieter neu auslösen, sonst nur die schon offene Liste.
   */
  update(view: MarkdownView, typed: boolean): void {
    const { main } = view.editorView.state.selection;
    const cell = cellFieldOf(view.editorView);
    const cursor = cell ? cell.position() : main.empty ? main.head : null;
    const current = this.active?.view === view ? this.activeProvider : null;
    if (cursor === null || view.getMode() !== 'source') {
      this.close(view);
      return;
    }
    const others = typed ? this.providers().filter((provider) => provider !== current) : [];
    for (const provider of current ? [current, ...others] : others) {
      if ((!cell || provider.worksInCells) && this.openAt(provider, view, cursor)) return;
    }
    if (current) this.close(view);
  }

  /**
   * Fragt genau diesen Anbieter an der Cursorstelle, auch ohne Eingabe davor, etwa für einen Befehl
   * „Vorschläge zeigen“. @returns ob er ausgelöst hat.
   */
  trigger(provider: EditorSuggestProvider, view: MarkdownView): boolean {
    const { head } = view.editorView.state.selection.main;
    return view.getMode() === 'source' && this.openAt(provider, view, head);
  }

  private openAt(provider: EditorSuggestProvider, view: MarkdownView, cursor: number): boolean {
    const trigger = this.triggerOf(provider, view, cursor);
    if (!trigger) return false;
    if (this.active && this.active.provider !== provider) this.active.provider.close();
    this.active = { provider, view };
    const context: EditorSuggestContext = { ...trigger, view };
    try {
      provider.open(context, () => anchorAt(view.editorView, trigger.from));
    } catch (error) {
      console.error('Vorschlagsliste konnte nicht öffnen:', error);
    }
    return true;
  }

  /** Die CodeMirror-Erweiterung für einen Editor; `MarkdownView` hängt sie selbst ein. */
  extensionFor(view: MarkdownView): Extension {
    return [
      Prec.highest(
        EditorView.domEventHandlers({
          keydown: (event) => {
            const scope = this.active?.view === view ? this.activeProvider?.openScope : null;
            return scope ? this.keymap.handleScopeKey(scope, event) : false;
          },
          // Klicks in die Liste nehmen den Fokus nicht (`mousedown` ohne Standard); ein echter
          // Fokuswechsel schließt sie.
          blur: () => this.close(view),
        }),
      ),
      EditorView.updateListener.of((update) => this.followUpdate(view, update)),
      ViewPlugin.define((editorView) => this.watchCells(view, editorView)),
    ];
  }

  /** Tasten und Fokus der Tabellenzellen: CodeMirror bekommt sie nicht, die Liste braucht sie. */
  private watchCells(view: MarkdownView, { dom }: EditorView): PluginValue {
    const isActive = ({ target }: Event) =>
      this.active?.view === view && (target as Element).matches('.table-cell-input');
    const keydown = (event: KeyboardEvent) => {
      const scope = isActive(event) ? this.activeProvider?.openScope : null;
      if (scope && this.keymap.handleScopeKey(scope, event)) event.stopPropagation();
    };
    // Der Cursor kann sich bewegt haben, ohne dass sich im Text etwas ändert.
    const follow = (event: Event) => {
      if (isActive(event) && this.activeProvider) this.update(view, false);
    };
    const focusout = (event: Event) => {
      if (isActive(event)) this.close(view);
    };
    dom.addEventListener('keydown', keydown, true);
    dom.addEventListener('keyup', follow);
    dom.addEventListener('click', follow);
    dom.addEventListener('focusout', focusout);
    return {
      destroy: () => {
        dom.removeEventListener('keydown', keydown, true);
        dom.removeEventListener('keyup', follow);
        dom.removeEventListener('click', follow);
        dom.removeEventListener('focusout', focusout);
        this.close(view);
      },
    };
  }

  private followUpdate(view: MarkdownView, update: ViewUpdate): void {
    if (!update.docChanged && !update.selectionSet) return;
    const typed = update.transactions.some(isTyping);
    if (typed || (this.active?.view === view && this.activeProvider)) this.update(view, typed);
  }

  private triggerOf(
    provider: EditorSuggestProvider,
    view: MarkdownView,
    cursor: number,
  ): EditorSuggestTrigger | null {
    try {
      return provider.onTrigger(view, cursor);
    } catch (error) {
      console.error('Auslöser einer Vorschlagsliste fehlerhaft:', error);
      return null;
    }
  }
}

/** Tippen und Löschen per Tastatur, nicht Einfügen aus Befehlen oder Plugins. */
function isTyping(transaction: Transaction): boolean {
  return (
    transaction.docChanged &&
    (transaction.isUserEvent('input.type') || transaction.isUserEvent('delete'))
  );
}

/**
 * Bildschirmposition einer Stelle im Editor. Ohne Layout (jsdom, ausgeblendeter Editor) gilt der
 * Inhaltsbereich des Editors, in einer Tabellenzelle deren Feld.
 */
export function anchorAt(editorView: EditorView, pos: number): AnchorRect {
  const cell = cellFieldOf(editorView)?.input.getBoundingClientRect();
  if (cell) return { left: cell.left, top: cell.top, bottom: cell.bottom, width: 0 };
  try {
    const coords = editorView.coordsAtPos(pos);
    if (coords) return { left: coords.left, top: coords.top, bottom: coords.bottom, width: 0 };
  } catch {
    // Kein Layout: weiter mit dem Rechteck des Editors.
  }
  const rect = editorView.contentDOM.getBoundingClientRect();
  return { left: rect.left, top: rect.top, bottom: rect.top, width: 0 };
}

/** Tab wählt wie Eingabe; beides üblich in schwebenden Listen im Editor. */
export function chooseWithTab<T>(popover: SuggestPopover<T>): void {
  popover.scope.register([], 'Tab', (event) => {
    if (!popover.list.chooseSelected(event)) return true;
    return false;
  });
}

export interface EditorSuggestHost {
  readonly document: Document;
  readonly keymap: Keymap;
}

/**
 * Basis für eigene Vorschlagslisten im Editor, etwa die Slash-Befehle (Bauplan 5, P2). Die Liste
 * ist ein {@link SuggestPopover} an der Stelle des Auslösers, reines DOM mit den Klassen, die
 * Themes kennen.
 *
 * Vorschläge dürfen asynchron kommen; es zählt nur die Antwort zum letzten Auslöser. Nach einer
 * Auswahl schließt die Liste.
 */
export abstract class EditorSuggest<T> implements EditorSuggestProvider {
  /** Der laufende Auslöser; `null`, solange die Liste zu ist. */
  context: EditorSuggestContext | null = null;
  /** Höchstzahl der gezeigten Vorschläge; 0 oder weniger heißt unbegrenzt. */
  limit = 100;
  readonly worksInCells: boolean = false;
  readonly popover: SuggestPopover<T>;
  private generation = 0;

  constructor(host: EditorSuggestHost) {
    this.popover = new SuggestPopover<T>({
      document: host.document,
      keymap: host.keymap,
      render: (value, el) => this.renderSuggestion(value, el),
      choose: (value, event) => {
        const context = this.context;
        if (!context) return;
        this.selectSuggestion(value, event, context);
        this.close();
      },
      onClose: () => {
        // Escape schließt nur das Popover; der Auslöser gilt danach als erledigt.
        this.generation++;
        this.context = null;
      },
    });
    chooseWithTab(this.popover);
  }

  get scope(): Scope {
    return this.popover.scope;
  }

  get isOpen(): boolean {
    return this.context !== null;
  }

  get openScope(): Scope | null {
    return this.popover.isOpen ? this.popover.scope : null;
  }

  setInstructions(instructions: readonly Instruction[]): void {
    this.popover.setInstructions(instructions);
  }

  open(context: EditorSuggestContext, anchor: () => AnchorRect): void {
    this.context = context;
    const generation = ++this.generation;
    let values: readonly T[] | Promise<readonly T[]>;
    try {
      values = this.getSuggestions(context);
    } catch (error) {
      console.error('Vorschläge konnten nicht ermittelt werden:', error);
      values = [];
    }
    const show = (result: readonly T[]) => {
      if (generation !== this.generation) return;
      this.popover.setDocument(context.view.editorView.dom.ownerDocument);
      this.popover.show(this.limit > 0 ? result.slice(0, this.limit) : result, anchor());
    };
    if (Array.isArray(values)) {
      show(values);
      return;
    }
    Promise.resolve(values).then(show, (error: unknown) => {
      console.error('Vorschläge konnten nicht ermittelt werden:', error);
      show([]);
    });
  }

  close(): void {
    this.generation++;
    this.context = null;
    this.popover.close();
  }

  abstract onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null;
  protected abstract getSuggestions(
    context: EditorSuggestContext,
  ): readonly T[] | Promise<readonly T[]>;
  protected abstract renderSuggestion(value: T, el: HTMLElement): void;
  /** Übernimmt einen Vorschlag; danach schließt die Liste von selbst. */
  protected abstract selectSuggestion(
    value: T,
    event: MouseEvent | KeyboardEvent,
    context: EditorSuggestContext,
  ): void;
}
