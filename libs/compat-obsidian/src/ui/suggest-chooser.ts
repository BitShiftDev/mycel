import type { SuggestionList } from '@mycel/api-v2';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3; im Korpus 14 von 100): die Liste hinter einem Vorschlagsdialog
 * (`modal.chooser`) oder Popover (`suggest.suggestions`). Plugins lesen `values` und
 * `selectedItem`, wählen selbst aus (Another Quick Switcher, Periodic Notes) oder ersetzen
 * {@link setSelectedItem}, um Trenner zu überspringen (Note Toolbar). Pfeiltasten und Maus laufen
 * deshalb über diese Methode.
 */
export class SuggestChooser<T> {
  /** Ohne `T`, damit `EditorSuggest<Person>` als `EditorSuggest<unknown>` durchgeht. */
  readonly #list: () => SuggestionList<unknown>;

  /** `list` erst beim Zugriff: Die Liste entsteht nach dem Chooser, der ihre Auswahl übernimmt. */
  constructor(
    readonly chooser: unknown,
    list: () => SuggestionList<T>,
  ) {
    this.#list = list as () => SuggestionList<unknown>;
  }

  /** Die gezeigten Vorschläge in ihrer Reihenfolge. */
  get values(): T[] {
    return [...this.#list().values] as T[];
  }

  /** Die Elemente dazu, `.suggestion-item`. */
  get suggestions(): HTMLElement[] {
    return [...this.#list().elements];
  }

  /** Index des ausgewählten Vorschlags; 0, solange es keine gibt. */
  get selectedItem(): number {
    return Math.max(0, this.#list().selectedIndex);
  }

  /** Wählt aus; über die Enden hinaus geht es im Kreis weiter. */
  setSelectedItem(index: number, event?: MouseEvent | KeyboardEvent | null): void {
    // Unter der Maus steht der Eintrag schon im Bild; scrollen würde ihn wegziehen.
    this.#list().setSelectedWrapped(index, !(event && 'button' in event));
  }

  /** Wie die Eingabetaste; `false`, wenn die Liste leer ist. */
  useSelectedItem(event: MouseEvent | KeyboardEvent): boolean {
    return this.#list().chooseSelected(event);
  }

  setSuggestions(values: readonly T[] | null | undefined): void {
    this.#list().setSuggestions(values ?? []);
  }

  /** Zeigt statt Vorschlägen einen Hinweis. */
  addMessage(text: string): void {
    this.#list().showEmptyState(text);
  }

  moveUp(event?: KeyboardEvent): void {
    this.setSelectedItem(this.selectedItem - 1, event);
  }

  moveDown(event?: KeyboardEvent): void {
    this.setSelectedItem(this.selectedItem + 1, event);
  }
}
