import type { Keymap } from '../keymap/keymap';
import { Scope } from '../keymap/scope';
import { renderInstructions, type Instruction } from './suggest-prompt';
import { SuggestionList, type SuggestionListOptions } from './suggestion-list';

/** Stelle, an der das Popover hängt, in Fensterkoordinaten (etwa `getBoundingClientRect()`). */
export interface AnchorRect {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
}

export interface SuggestPopoverOptions<T> {
  readonly document: Document;
  readonly keymap: Keymap;
  /** Elternbereich der Tastenbelegung; Standard ist der Bereich der App. */
  readonly parentScope?: Scope;
  readonly render: (value: T, el: HTMLElement) => void;
  readonly choose: (value: T, event: MouseEvent | KeyboardEvent) => void;
  /** Wird nach dem Schließen gerufen, auch bei Escape. */
  readonly onClose?: () => void;
  /** Siehe `SuggestionListOptions.select`. */
  readonly select?: SuggestionListOptions<T>['select'];
}

/** Abstand zwischen Anker und Popover sowie zum Fensterrand. */
const GAP = 4;

/**
 * Schwebende Vorschlagsliste unter einem Eingabefeld oder dem Cursor (Bauplan 6.2:
 * `PopoverSuggest`, `AbstractInputSuggest`, später `EditorSuggest`). Struktur wie in Themes
 * üblich: `.suggestion-container > .suggestion > .suggestion-item`.
 *
 * Solange es offen ist, gehören Pfeiltasten, Eingabe und Escape dem Popover; alles andere geht
 * an den Elternbereich weiter, Tippen ins Eingabefeld bleibt also möglich.
 */
export class SuggestPopover<T> {
  readonly containerEl: HTMLElement;
  readonly suggestEl: HTMLElement;
  /** Hinweise unter der Liste (`.prompt-instructions`); leer, solange niemand welche setzt. */
  readonly instructionsEl: HTMLElement;
  readonly scope: Scope;
  readonly list: SuggestionList<T>;
  private open_ = false;
  private document: Document;

  constructor(private readonly options: SuggestPopoverOptions<T>) {
    const { document } = options;
    this.document = document;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'suggestion-container';
    this.suggestEl = document.createElement('div');
    this.suggestEl.className = 'suggestion';
    this.instructionsEl = document.createElement('div');
    this.instructionsEl.className = 'prompt-instructions';
    this.containerEl.append(this.suggestEl, this.instructionsEl);
    // Ein Klick in die Liste darf dem Eingabefeld nicht den Fokus nehmen.
    this.containerEl.addEventListener('mousedown', (event) => event.preventDefault());

    this.list = new SuggestionList({
      containerEl: this.suggestEl,
      render: options.render,
      choose: options.choose,
      ...(options.select ? { select: options.select } : {}),
    });
    this.scope = new Scope(options.parentScope ?? options.keymap.rootScope);
    this.scope.register([], 'ArrowUp', (event) => {
      this.list.moveUp(event);
      return false;
    });
    this.scope.register([], 'ArrowDown', (event) => {
      this.list.moveDown(event);
      return false;
    });
    this.scope.register(null, 'Enter', (event) => {
      if (!this.list.chooseSelected(event)) return true;
      return false;
    });
    this.scope.register([], 'Escape', () => {
      this.close();
      return false;
    });
  }

  get isOpen(): boolean {
    return this.open_;
  }

  /** Setzt die Hinweise unter der Liste, etwa `↵` – „Einfügen“. */
  setInstructions(instructions: readonly Instruction[]): void {
    renderInstructions(this.instructionsEl, instructions);
  }

  /**
   * Wechselt das Dokument, in dem das Popover erscheint, etwa für einen Editor in einem
   * Popout-Fenster; ein offenes Popover wandert mit.
   */
  setDocument(document: Document): void {
    if (document === this.document) return;
    this.document = document;
    if (this.open_) document.body.append(this.containerEl);
  }

  /** Zeigt Vorschläge an einem Anker; ohne Vorschläge schließt das Popover. */
  show(values: readonly T[], anchor: AnchorRect): void {
    if (values.length === 0) {
      this.close();
      return;
    }
    this.list.setSuggestions(values);
    if (!this.open_) {
      this.open_ = true;
      this.document.body.append(this.containerEl);
      this.options.keymap.pushScope(this.scope);
    }
    this.position(anchor);
  }

  /** Setzt das Popover unter den Anker, oder darüber, wenn unten kein Platz ist. */
  position(anchor: AnchorRect): void {
    const view = this.document.defaultView;
    const style = this.containerEl.style;
    style.position = 'fixed';
    style.minWidth = `${Math.round(anchor.width)}px`;
    const { height, width } = this.containerEl.getBoundingClientRect();
    const innerHeight = view?.innerHeight ?? Number.POSITIVE_INFINITY;
    const innerWidth = view?.innerWidth ?? Number.POSITIVE_INFINITY;
    const below = anchor.bottom + GAP;
    const top =
      below + height > innerHeight - GAP ? Math.max(GAP, anchor.top - GAP - height) : below;
    const left = Math.max(GAP, Math.min(anchor.left, innerWidth - width - GAP));
    style.top = `${Math.round(top)}px`;
    style.left = `${Math.round(left)}px`;
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.options.keymap.popScope(this.scope);
    this.containerEl.remove();
    this.options.onClose?.();
  }
}
