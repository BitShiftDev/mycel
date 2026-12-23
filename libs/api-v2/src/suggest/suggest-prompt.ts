import { t } from '@mycel/i18n';
import type { Scope } from '../keymap/scope';
import { SuggestionList, type SuggestionListOptions } from './suggestion-list';

/** Ein Hinweis unter den Vorschlägen, etwa `↵` – „Öffnen“. */
export interface Instruction {
  readonly command: string;
  readonly purpose: string;
}

export interface SuggestPromptOptions<T> {
  /** Das Dialogelement (`.prompt`), in das Eingabefeld und Ergebnisse gehängt werden. */
  readonly parentEl: HTMLElement;
  /** Bereich des Dialogs; darin melden sich Pfeiltasten und Eingabe an. */
  readonly scope: Scope;
  readonly getSuggestions: (query: string) => readonly T[] | Promise<readonly T[]>;
  readonly render: (value: T, el: HTMLElement) => void;
  readonly choose: (value: T, event: MouseEvent | KeyboardEvent) => void;
  /** Höchstzahl der gezeigten Vorschläge; 0 oder weniger heißt unbegrenzt. Wird je Suche gelesen. */
  readonly limit?: () => number;
  /** Ohne Vorschläge; Standard ist {@link SuggestPrompt.showEmptyState} mit `emptyStateText`. */
  readonly onNoSuggestion?: () => void;
  readonly emptyStateText?: () => string;
  /** Statt {@link SuggestPrompt.update} nach einer Eingabe. */
  readonly requestUpdate?: () => void;
  /** Siehe `SuggestionListOptions.select`. */
  readonly select?: SuggestionListOptions<T>['select'];
  /** Siehe `SuggestionListOptions.group`. */
  readonly group?: SuggestionListOptions<T>['group'];
}

/**
 * Füllt `.prompt-instructions` mit Hinweisen (`.prompt-instruction`); Vorschlagsdialoge und
 * schwebende Listen teilen diesen Aufbau.
 */
export function renderInstructions(el: HTMLElement, instructions: readonly Instruction[]): void {
  const document = el.ownerDocument;
  el.replaceChildren(
    ...instructions.map(({ command, purpose }) => {
      const instructionEl = document.createElement('div');
      instructionEl.className = 'prompt-instruction';
      const commandEl = document.createElement('span');
      commandEl.className = 'prompt-instruction-command';
      commandEl.textContent = command;
      const purposeEl = document.createElement('span');
      purposeEl.textContent = purpose;
      instructionEl.append(commandEl, purposeEl);
      return instructionEl;
    }),
  );
}

const DEFAULT_EMPTY_TEXT = t('common.noMatches');

/**
 * Eingabefeld mit Vorschlagsliste im Aufbau, den Themes für Vorschlagsdialoge kennen:
 * `.prompt-input-container > input.prompt-input`, `.prompt-results` und `.prompt-instructions`
 * (Bauplan 6.3). Befehlspalette, Quick Switcher und `SuggestModal` der Kompatibilitätsschicht
 * nutzen ihn gleichermaßen.
 *
 * Jede Eingabe fragt neue Vorschläge an; kommen sie asynchron, gilt nur die Antwort auf die
 * letzte Anfrage.
 */
export class SuggestPrompt<T> {
  readonly inputEl: HTMLInputElement;
  readonly resultContainerEl: HTMLElement;
  readonly instructionsEl: HTMLElement;
  readonly list: SuggestionList<T>;
  private generation = 0;

  constructor(private readonly options: SuggestPromptOptions<T>) {
    const document = options.parentEl.ownerDocument;
    const inputContainerEl = document.createElement('div');
    inputContainerEl.className = 'prompt-input-container';
    this.inputEl = document.createElement('input');
    this.inputEl.className = 'prompt-input';
    this.inputEl.type = 'text';
    this.inputEl.spellcheck = false;
    this.inputEl.setAttribute('enterkeyhint', 'done');
    inputContainerEl.append(this.inputEl);
    this.resultContainerEl = document.createElement('div');
    this.resultContainerEl.className = 'prompt-results';
    this.instructionsEl = document.createElement('div');
    this.instructionsEl.className = 'prompt-instructions';
    options.parentEl.append(inputContainerEl, this.resultContainerEl, this.instructionsEl);

    this.list = new SuggestionList({
      containerEl: this.resultContainerEl,
      render: options.render,
      choose: options.choose,
      ...(options.select ? { select: options.select } : {}),
      ...(options.group ? { group: options.group } : {}),
    });
    this.inputEl.addEventListener('input', () => {
      if (options.requestUpdate) options.requestUpdate();
      else void this.update();
    });

    const { scope } = options;
    scope.register([], 'ArrowUp', (event) => {
      this.list.moveUp(event);
      return false;
    });
    scope.register([], 'ArrowDown', (event) => {
      this.list.moveDown(event);
      return false;
    });
    // Alle Modifikatoren: Wer wählt, prüft selbst etwa Strg+Eingabe für „im neuen Tab“.
    scope.register(null, 'Enter', (event) => {
      this.list.chooseSelected(event);
      return false;
    });
  }

  setPlaceholder(placeholder: string): void {
    this.inputEl.placeholder = placeholder;
  }

  setInstructions(instructions: readonly Instruction[]): void {
    renderInstructions(this.instructionsEl, instructions);
  }

  showEmptyState(text = this.options.emptyStateText?.() ?? DEFAULT_EMPTY_TEXT): void {
    this.list.showEmptyState(text);
  }

  /** Fragt Vorschläge zum aktuellen Text an und zeigt sie. */
  async update(): Promise<void> {
    const generation = ++this.generation;
    let values: readonly T[];
    try {
      values = await this.options.getSuggestions(this.inputEl.value);
    } catch (error) {
      console.error('Vorschläge konnten nicht ermittelt werden:', error);
      values = [];
    }
    if (generation !== this.generation) return;
    const limit = this.options.limit?.() ?? 0;
    const shown = limit > 0 ? values.slice(0, limit) : values;
    if (shown.length > 0) {
      this.list.setSuggestions(shown);
      return;
    }
    this.list.setSuggestions([]);
    if (this.options.onNoSuggestion) this.options.onNoSuggestion();
    else this.showEmptyState();
  }

  /** Verwirft noch ausstehende Antworten, etwa beim Schließen. */
  cancel(): void {
    this.generation++;
  }
}
