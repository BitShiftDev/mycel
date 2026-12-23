import { t } from '@mycel/i18n';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from '../modal/modal-frame';
import { SuggestPrompt, type Instruction } from './suggest-prompt';

export interface PromptModalHost {
  readonly document: Document;
  readonly keymap: Keymap;
}

/**
 * Vorschlagsdialog für eigene Funktionen wie Befehlspalette und Quick Switcher (Bauplan 5, P2):
 * {@link ModalFrame} mit Klasse `prompt` und {@link SuggestPrompt}.
 *
 * Nach einer Wahl schließt der Dialog zuerst, dann läuft {@link onChooseSuggestion}; so öffnet
 * etwa ein Befehl, der selbst einen Dialog zeigt, ihn nicht unter dem alten.
 */
export abstract class PromptModal<T> {
  /** Höchstzahl der gezeigten Vorschläge; 0 heißt unbegrenzt. */
  limit = 50;
  emptyStateText = t('common.noMatches');
  protected readonly frame: ModalFrame;
  protected readonly prompt: SuggestPrompt<T>;

  constructor(host: PromptModalHost) {
    this.frame = new ModalFrame({
      document: host.document,
      keymap: host.keymap,
      className: 'prompt',
      onCloseRequest: () => this.close(),
    });
    this.prompt = new SuggestPrompt<T>({
      parentEl: this.frame.modalEl,
      scope: this.frame.scope,
      getSuggestions: (query) => this.getSuggestions(query),
      render: (value, el) => this.renderSuggestion(value, el),
      choose: (value, event) => this.choose(value, event),
      group: (value) => this.groupOf(value),
      limit: () => this.limit,
      emptyStateText: () => this.emptyStateText,
    });
  }

  get inputEl(): HTMLInputElement {
    return this.prompt.inputEl;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  setPlaceholder(placeholder: string): this {
    this.prompt.setPlaceholder(placeholder);
    return this;
  }

  setInstructions(instructions: readonly Instruction[]): this {
    this.prompt.setInstructions(instructions);
    return this;
  }

  /** Öffnet den Dialog, fokussiert das Eingabefeld und zeigt die ersten Vorschläge. */
  open(): Promise<void> {
    this.frame.open();
    this.prompt.inputEl.focus();
    return this.prompt.update();
  }

  close(): void {
    this.prompt.cancel();
    this.frame.close();
  }

  protected abstract getSuggestions(query: string): readonly T[] | Promise<readonly T[]>;
  protected abstract renderSuggestion(value: T, el: HTMLElement): void;

  /** Überschrift, unter der ein Vorschlag steht; ohne Gruppen `null`. */
  protected groupOf(_value: T): string | null {
    return null;
  }

  protected abstract onChooseSuggestion(value: T, event: MouseEvent | KeyboardEvent): unknown;

  private choose(value: T, event: MouseEvent | KeyboardEvent): void {
    this.close();
    try {
      const result = this.onChooseSuggestion(value, event);
      if (result instanceof Promise) {
        result.catch((error: unknown) => console.error('Auswahl fehlgeschlagen:', error));
      }
    } catch (error) {
      console.error('Auswahl fehlgeschlagen:', error);
    }
  }
}
