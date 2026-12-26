import { t } from '@mycel/i18n';
import {
  prepareFuzzySearch,
  renderResults,
  sortSearchResults,
  SuggestPrompt,
  type Instruction,
  type SearchResult,
} from '@mycel/api-v2';
import type { App } from '../api/app';
import { Modal } from './modal';
import { SuggestChooser } from './suggest-chooser';

/** Vorschlagsliste je Dialog; außerhalb der Instanz, siehe `Component`. */
const prompts = new WeakMap<SuggestModal<unknown>, SuggestPrompt<unknown>>();

/** Der Text, mit dem ein Dialog zuletzt geschlossen wurde. */
const closedWith = new WeakMap<object, string>();

function promptOf<T>(modal: SuggestModal<T>): SuggestPrompt<T> {
  const prompt = prompts.get(modal as SuggestModal<unknown>);
  if (!prompt) throw new Error(t('pluginUi.suggestModalNotReady'));
  return prompt as SuggestPrompt<T>;
}

/**
 * Dialog mit Eingabefeld und Vorschlagsliste (Bauplan 6.2, Stufe 1; 17 der Top-100-Plugins,
 * als `FuzzySuggestModal` 35). Aufbau und Tasten kommen aus {@link SuggestPrompt} in API v2; das
 * Dialogelement trägt wie in Themes erwartet die Klasse `prompt`.
 *
 * Nach einer Wahl schließt der Dialog, dann läuft `onChooseSuggestion`. Plugins, die in
 * `onClose` auf „nichts gewählt“ prüfen, überschreiben dafür `selectSuggestion`; diese
 * Reihenfolge ist mit den Differenztests zu bestätigen (Bauplan 10, Schritt 3).
 */
export abstract class SuggestModal<T> extends Modal {
  limit = 100;
  emptyStateText = t('common.noMatches');
  inputEl: HTMLInputElement;
  resultContainerEl: HTMLElement;
  /** Inoffiziell (Bauplan 6.2, Stufe 3): die Vorschlagsliste, siehe {@link SuggestChooser}. */
  chooser: SuggestChooser<T>;

  constructor(app: App) {
    super(app);
    this.modalEl.className = 'prompt';
    this.modalEl.replaceChildren();
    this.chooser = new SuggestChooser<T>(this, () => promptOf(this).list);
    const prompt = new SuggestPrompt<T>({
      parentEl: this.modalEl,
      scope: this.scope,
      getSuggestions: (query) => this.getSuggestions(query),
      render: (value, el) => this.renderSuggestion(value, el),
      choose: (value, event) => this.selectSuggestion(value, event),
      limit: () => this.limit,
      emptyStateText: () => this.emptyStateText,
      onNoSuggestion: () => this.onNoSuggestion(),
      requestUpdate: () => this.updateSuggestions(),
      select: (index, event) => this.chooser.setSelectedItem(index, event),
    });
    prompts.set(this as SuggestModal<unknown>, prompt as SuggestPrompt<unknown>);
    this.inputEl = prompt.inputEl;
    this.resultContainerEl = prompt.resultContainerEl;
  }

  override open(): void {
    // Templater öffnet immer dieselbe Instanz und erwartet ein leeres Feld. Einen Text, den das
    // Plugin seit dem Schließen selbst gesetzt hat, behält der Dialog.
    if (this.inputEl.value === closedWith.get(this)) this.inputEl.value = '';
    closedWith.delete(this);
    super.open();
    this.inputEl.focus();
    this.updateSuggestions();
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): fragt die Vorschläge zum aktuellen Text neu ab. Läuft beim
   * Öffnen und nach jeder Eingabe; Quick Switcher++ überschreibt die Methode, Citations ruft sie,
   * sobald die Literatur geladen ist.
   */
  updateSuggestions(): void {
    void promptOf(this).update();
  }

  override close(): void {
    promptOf(this).cancel();
    closedWith.set(this, this.inputEl.value);
    super.close();
  }

  setPlaceholder(placeholder: string): void {
    promptOf(this).setPlaceholder(placeholder);
  }

  setInstructions(instructions: Instruction[]): void {
    promptOf(this).setInstructions(instructions);
  }

  onNoSuggestion(): void {
    promptOf(this).showEmptyState(this.emptyStateText);
  }

  selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void {
    this.close();
    this.onChooseSuggestion(value, evt);
  }

  selectActiveSuggestion(evt: MouseEvent | KeyboardEvent): void {
    promptOf(this).list.chooseSelected(evt);
  }

  abstract getSuggestions(query: string): T[] | Promise<T[]>;
  abstract renderSuggestion(value: T, el: HTMLElement): void;
  abstract onChooseSuggestion(item: T, evt: MouseEvent | KeyboardEvent): void;
}

/** Ergebnis der unscharfen Suche je Eintrag, wie `FuzzyMatch` in `obsidian.d.ts`. */
export interface FuzzyMatch<T> {
  item: T;
  match: SearchResult;
}

/**
 * Vorschlagsdialog mit unscharfer Suche über `getItemText`; ohne Eingabe zeigt er alle Einträge
 * in der Reihenfolge von `getItems`.
 */
export abstract class FuzzySuggestModal<T> extends SuggestModal<FuzzyMatch<T>> {
  getSuggestions(query: string): FuzzyMatch<T>[] {
    const search = prepareFuzzySearch(query);
    const results = this.getItems().flatMap((item) => {
      const match = search(this.getItemText(item));
      return match ? [{ item, match }] : [];
    });
    sortSearchResults(results);
    return results;
  }

  renderSuggestion(item: FuzzyMatch<T>, el: HTMLElement): void {
    renderResults(el, this.getItemText(item.item), item.match);
  }

  onChooseSuggestion(item: FuzzyMatch<T>, evt: MouseEvent | KeyboardEvent): void {
    this.onChooseItem(item.item, evt);
  }

  abstract getItems(): T[];
  abstract getItemText(item: T): string;
  abstract onChooseItem(item: T, evt: MouseEvent | KeyboardEvent): void;
}
