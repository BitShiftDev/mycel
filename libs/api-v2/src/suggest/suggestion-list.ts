export interface SuggestionListOptions<T> {
  /** Container der Einträge, etwa `.prompt-results` oder `.suggestion`. */
  readonly containerEl: HTMLElement;
  /** Füllt das leere `.suggestion-item` eines Vorschlags. */
  readonly render: (value: T, el: HTMLElement) => void;
  /** Mausklick oder Eingabetaste auf einem Vorschlag. */
  readonly choose: (value: T, event: MouseEvent | KeyboardEvent) => void;
  /**
   * Übernimmt das Auswählen per Tasten und Maus; Standard ist {@link SuggestionList.setSelected}.
   * `index` darf über die Enden hinauszeigen. Die Kompatibilitätsschicht leitet ihn über
   * `chooser.setSelectedItem`, weil Plugins diese Methode ersetzen, etwa um Trenner zu
   * überspringen.
   */
  readonly select?: (index: number, event?: MouseEvent | KeyboardEvent) => void;
  /**
   * Gruppe eines Vorschlags: Vor dem ersten jeder Gruppe steht ihr Name als Überschrift
   * (`.suggestion-heading`), die sich nicht auswählen lässt. `null` heißt ohne Überschrift.
   */
  readonly group?: (value: T) => string | null;
}

/**
 * Eine Liste von Vorschlägen mit Auswahl, wie sie Vorschlagsdialoge und Popover teilen
 * (Bauplan 6.2: `SuggestModal`, `AbstractInputSuggest`, `EditorSuggest`).
 *
 * Jeder Vorschlag ist ein `.suggestion-item`, der ausgewählte trägt `is-selected`; Themes stylen
 * diese Klassen. Die Maus wählt nur bei echter Bewegung aus, damit Blättern per Tastatur nicht an
 * einem stehenden Mauszeiger hängen bleibt. Ein Klick nimmt dem Eingabefeld nicht den Fokus.
 */
export class SuggestionList<T> {
  private items: { readonly value: T; readonly el: HTMLElement }[] = [];
  private selected = -1;

  constructor(private readonly options: SuggestionListOptions<T>) {
    options.containerEl.setAttribute('role', 'listbox');
  }

  get values(): readonly T[] {
    return this.items.map((item) => item.value);
  }

  /** Die Elemente (`.suggestion-item`) in der Reihenfolge der Vorschläge. */
  get elements(): readonly HTMLElement[] {
    return this.items.map((item) => item.el);
  }

  get selectedIndex(): number {
    return this.selected;
  }

  get selectedValue(): T | undefined {
    return this.items[this.selected]?.value;
  }

  /** Ersetzt die Vorschläge; der erste ist ausgewählt. */
  setSuggestions(values: readonly T[]): void {
    const { containerEl } = this.options;
    const document = containerEl.ownerDocument;
    containerEl.replaceChildren();
    let group: string | null = null;
    this.items = values.map((value, index) => {
      const next = this.options.group?.(value) ?? null;
      if (next !== null && next !== group) {
        const headingEl = document.createElement('div');
        headingEl.className = 'suggestion-heading';
        headingEl.setAttribute('role', 'presentation');
        headingEl.textContent = next;
        containerEl.append(headingEl);
      }
      group = next;
      const el = document.createElement('div');
      el.className = 'suggestion-item';
      el.setAttribute('role', 'option');
      try {
        this.options.render(value, el);
      } catch (error) {
        console.error('Vorschlag konnte nicht gezeichnet werden:', error);
      }
      el.addEventListener('mousemove', (event) => {
        if (this.selected !== index) this.select(index, event);
      });
      el.addEventListener('mousedown', (event) => event.preventDefault());
      el.addEventListener('click', (event) => {
        this.select(index, event);
        this.options.choose(value, event);
      });
      containerEl.append(el);
      return { value, el };
    });
    this.selected = -1;
    this.setSelected(0, false);
  }

  /** Zeigt statt Vorschlägen einen Hinweis (`.suggestion-empty`). */
  showEmptyState(text: string): void {
    const { containerEl } = this.options;
    this.items = [];
    this.selected = -1;
    const emptyEl = containerEl.ownerDocument.createElement('div');
    emptyEl.className = 'suggestion-empty';
    emptyEl.textContent = text;
    containerEl.replaceChildren(emptyEl);
  }

  /** Wählt einen Vorschlag aus; Werte außerhalb der Liste werden begrenzt. */
  setSelected(index: number, scroll = true): void {
    if (this.items.length === 0) return;
    const next = Math.max(0, Math.min(index, this.items.length - 1));
    const previous = this.items[this.selected];
    previous?.el.classList.remove('is-selected');
    previous?.el.setAttribute('aria-selected', 'false');
    this.selected = next;
    const current = this.items[next];
    if (!current) return;
    current.el.classList.add('is-selected');
    current.el.setAttribute('aria-selected', 'true');
    if (scroll) current.el.scrollIntoView?.({ block: 'nearest' });
  }

  /** Auswahl eins nach oben; vom ersten Eintrag springt sie zum letzten. */
  moveUp(event?: KeyboardEvent): void {
    this.select(this.selected - 1, event);
  }

  /** Auswahl eins nach unten; vom letzten Eintrag springt sie zum ersten. */
  moveDown(event?: KeyboardEvent): void {
    this.select(this.selected + 1, event);
  }

  /** Wählt aus wie {@link setSelected}, zählt über die Enden der Liste aber im Kreis weiter. */
  setSelectedWrapped(index: number, scroll = true): void {
    const count = this.items.length;
    if (count > 0) this.setSelected(((index % count) + count) % count, scroll);
  }

  private select(index: number, event?: MouseEvent | KeyboardEvent): void {
    if (this.items.length === 0) return;
    if (this.options.select) this.options.select(index, event);
    // Unter der Maus steht der Eintrag schon im Bild; scrollen würde ihn wegziehen.
    else this.setSelectedWrapped(index, !(event && 'button' in event));
  }

  /**
   * Wählt den ausgewählten Vorschlag.
   * @returns `false`, wenn die Liste leer ist.
   */
  chooseSelected(event: MouseEvent | KeyboardEvent): boolean {
    const item = this.items[this.selected];
    if (!item) return false;
    this.options.choose(item.value, event);
    return true;
  }
}
