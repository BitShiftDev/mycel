import { t } from '@mycel/i18n';
import { SuggestPopover, type AnchorRect, type Scope } from '@mycel/api-v2';
import { workbenchOf } from '../api/app-context';
import type { App } from '../api/app';
import { SuggestChooser } from './suggest-chooser';

interface PopoverState {
  readonly popover: SuggestPopover<unknown>;
  values: readonly unknown[];
  anchor: AnchorRect | null;
}

/** Popover und Zustand je Instanz; außerhalb der Instanz, siehe `Component`. */
const popovers = new WeakMap<PopoverSuggest<unknown>, PopoverState>();

function stateOf(suggest: PopoverSuggest<unknown>): PopoverState {
  const state = popovers.get(suggest);
  if (!state) throw new Error(t('pluginErrors.popoverNotReady'));
  return state;
}

/** Das Popover einer Instanz; für Unterklassen der Schicht, nicht Teil der Plugin-API. */
export function popoverOf<T>(suggest: PopoverSuggest<T>): SuggestPopover<T> {
  return stateOf(suggest as PopoverSuggest<unknown>).popover as SuggestPopover<T>;
}

/** Zeigt Vorschläge an einem Anker; für Unterklassen der Schicht, nicht Teil der Plugin-API. */
export function showPopoverSuggestions<T>(
  suggest: PopoverSuggest<T>,
  values: readonly T[],
  anchor: AnchorRect,
): void {
  const state = stateOf(suggest as PopoverSuggest<unknown>);
  state.anchor = anchor;
  suggest.showSuggestions(values);
}

/**
 * Basis schwebender Vorschlagslisten (Bauplan 6.2, Stufe 1). Darstellung, Tasten und Position
 * kommen aus {@link SuggestPopover} in API v2; `scope` ist dessen Bereich, Elternbereich ist der
 * übergebene oder der der App.
 */
export abstract class PopoverSuggest<T> {
  app: App;
  scope: Scope;
  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): `.suggestion-container` des Popovers. Kanban und Thino
   * geben ihm eigene Klassen und hängen eine Datumsauswahl hinein.
   */
  readonly suggestEl: HTMLElement;
  /** Inoffiziell (Stufe 3): die Liste, siehe {@link SuggestChooser} (Various Complements). */
  suggestions: SuggestChooser<T>;

  constructor(app: App, scope?: Scope) {
    this.app = app;
    const { document, keymap } = workbenchOf(app);
    const chooser = new SuggestChooser<T>(this, () => popover.list);
    this.suggestions = chooser;
    const popover: SuggestPopover<T> = new SuggestPopover<T>({
      document,
      keymap,
      parentScope: scope ?? keymap.rootScope,
      render: (value, el) => this.renderSuggestion(value, el),
      choose: (value, event) => this.selectSuggestion(value, event),
      select: (index, event) => chooser.setSelectedItem(index, event),
    });
    this.scope = popover.scope;
    this.suggestEl = popover.containerEl;
    // Escape über `close()`, damit Unterklassen von Plugins, die `close` überschreiben, es merken.
    this.scope.register([], 'Escape', () => {
      this.close();
      return false;
    });
    popovers.set(this as PopoverSuggest<unknown>, {
      popover: popover as SuggestPopover<unknown>,
      values: [],
      anchor: null,
    });
  }

  /** Inoffiziell (Stufe 3): ob die Liste zu sehen ist (Various Complements). */
  get isOpen(): boolean {
    return popovers.get(this as PopoverSuggest<unknown>)?.popover.isOpen ?? false;
  }

  /** Eine Unterklasse, die ihren Zustand selbst führt, behält ihren Wert. */
  set isOpen(value: boolean) {
    Object.defineProperty(this, 'isOpen', { value, writable: true, configurable: true });
  }

  onHistoryBack(): void {
    this.close();
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): zeigt die Werte am letzten Anker. Iconic wickelt die
   * Methode ein, um die Zeilen mit eigenen Icons zu versehen; deshalb läuft jede Anzeige hierüber.
   */
  showSuggestions(values: readonly T[]): void {
    const state = stateOf(this as PopoverSuggest<unknown>);
    state.values = values;
    if (state.anchor) state.popover.show(values, state.anchor);
  }

  /** Zeigt die zuletzt ermittelten Vorschläge wieder an. */
  open(): void {
    const state = stateOf(this as PopoverSuggest<unknown>);
    if (state.anchor) state.popover.show(state.values, state.anchor);
  }

  close(): void {
    stateOf(this as PopoverSuggest<unknown>).popover.close();
  }

  abstract renderSuggestion(value: T, el: HTMLElement): void;
  abstract selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void;
}
