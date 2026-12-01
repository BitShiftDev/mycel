import type { Keymap } from '../keymap/keymap';
import { Scope } from '../keymap/scope';
import { SuggestionList } from './suggestion-list';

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
  readonly scope: Scope;
  readonly list: SuggestionList<T>;
  private open_ = false;

  constructor(private readonly options: SuggestPopoverOptions<T>) {
    const { document } = options;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'suggestion-container';
    this.suggestEl = document.createElement('div');
    this.suggestEl.className = 'suggestion';
    this.containerEl.append(this.suggestEl);
    // Ein Klick in die Liste darf dem Eingabefeld nicht den Fokus nehmen.
    this.containerEl.addEventListener('mousedown', (event) => event.preventDefault());

    this.list = new SuggestionList({
      containerEl: this.suggestEl,
      render: options.render,
      choose: options.choose,
    });
    this.scope = new Scope(options.parentScope ?? options.keymap.rootScope);
    this.scope.register([], 'ArrowUp', () => {
      this.list.moveUp();
      return false;
    });
    this.scope.register([], 'ArrowDown', () => {
      this.list.moveDown();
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

  /** Zeigt Vorschläge an einem Anker; ohne Vorschläge schließt das Popover. */
  show(values: readonly T[], anchor: AnchorRect): void {
    if (values.length === 0) {
      this.close();
      return;
    }
    this.list.setSuggestions(values);
    if (!this.open_) {
      this.open_ = true;
      this.options.document.body.append(this.containerEl);
      this.options.keymap.pushScope(this.scope);
    }
    this.position(anchor);
  }

  /** Setzt das Popover unter den Anker, oder darüber, wenn unten kein Platz ist. */
  position(anchor: AnchorRect): void {
    const view = this.options.document.defaultView;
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
