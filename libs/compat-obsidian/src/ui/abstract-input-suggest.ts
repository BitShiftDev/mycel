import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { PopoverSuggest, showPopoverSuggestions } from './popover-suggest';

type SelectCallback<T> = (value: T, evt: MouseEvent | KeyboardEvent) => unknown;

interface InputSuggestState {
  readonly inputEl: HTMLInputElement | HTMLDivElement;
  generation: number;
  onSelect: SelectCallback<unknown> | null;
}

/** Zustand je Instanz; außerhalb der Instanz, siehe `Component`. */
const inputStates = new WeakMap<AbstractInputSuggest<unknown>, InputSuggestState>();

/** Über den Tag-Namen statt `instanceof`: Elemente aus Popout-Fenstern haben eigene Prototypen. */
function isInput(el: HTMLInputElement | HTMLDivElement): el is HTMLInputElement {
  return el.tagName === 'INPUT';
}

function stateOf(suggest: AbstractInputSuggest<unknown>): InputSuggestState {
  const state = inputStates.get(suggest);
  if (!state)
    throw new Error(t('pluginErrors.constructorNotRun', { name: 'AbstractInputSuggest' }));
  return state;
}

/**
 * Vorschläge beim Tippen in ein Eingabefeld oder ein `contenteditable`-Element (Bauplan 6.2;
 * 21 der Top-100-Plugins, meist für Datei- und Ordnerauswahl in Einstellungen).
 *
 * Jede Eingabe und jeder Fokus fragt neue Vorschläge an, nur die Antwort auf die letzte gilt.
 * Ohne Vorschläge und beim Verlassen des Felds schließt die Liste.
 */
export abstract class AbstractInputSuggest<T> extends PopoverSuggest<T> {
  limit = 100;

  constructor(app: App, textInputEl: HTMLInputElement | HTMLDivElement) {
    super(app);
    inputStates.set(this as AbstractInputSuggest<unknown>, {
      inputEl: textInputEl,
      generation: 0,
      onSelect: null,
    });
    const refresh = () => void refreshSuggestions(this);
    textInputEl.addEventListener('input', refresh);
    textInputEl.addEventListener('focus', refresh);
    textInputEl.addEventListener('blur', () => this.close());
  }

  setValue(value: string): void {
    const { inputEl } = stateOf(this as AbstractInputSuggest<unknown>);
    if (isInput(inputEl)) inputEl.value = value;
    else inputEl.textContent = value;
  }

  getValue(): string {
    const { inputEl } = stateOf(this as AbstractInputSuggest<unknown>);
    return isInput(inputEl) ? inputEl.value : (inputEl.textContent ?? '');
  }

  /** Ruft den Callback aus {@link onSelect} und schließt die Liste. */
  selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void {
    stateOf(this as AbstractInputSuggest<unknown>).onSelect?.(value, evt);
    this.close();
  }

  onSelect(callback: SelectCallback<T>): this {
    stateOf(this as AbstractInputSuggest<unknown>).onSelect = callback as SelectCallback<unknown>;
    return this;
  }

  protected abstract getSuggestions(query: string): T[] | Promise<T[]>;
}

async function refreshSuggestions<T>(suggest: AbstractInputSuggest<T>): Promise<void> {
  const state = stateOf(suggest as AbstractInputSuggest<unknown>);
  const generation = ++state.generation;
  let values: T[];
  try {
    // Geschützte Methode der Plugin-Klasse; die Schicht ruft sie wie das Original von außen.
    values = await (
      suggest as unknown as { getSuggestions(query: string): T[] | Promise<T[]> }
    ).getSuggestions(suggest.getValue());
  } catch (error) {
    console.error('Vorschläge konnten nicht ermittelt werden:', error);
    values = [];
  }
  if (generation !== state.generation) return;
  if (state.inputEl.ownerDocument.activeElement !== state.inputEl) return;
  const shown = suggest.limit > 0 ? values.slice(0, suggest.limit) : values;
  showPopoverSuggestions(suggest, shown, state.inputEl.getBoundingClientRect());
}
