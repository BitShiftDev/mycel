import { SuggestPopover, type AnchorRect, type Scope } from '@mycel/api-v2';
import { workbenchOf } from '../api/app-context';
import type { App } from '../api/app';

interface PopoverState {
  readonly popover: SuggestPopover<unknown>;
  values: readonly unknown[];
  anchor: AnchorRect | null;
}

/** Popover und Zustand je Instanz; außerhalb der Instanz, siehe `Component`. */
const popovers = new WeakMap<PopoverSuggest<unknown>, PopoverState>();

function stateOf(suggest: PopoverSuggest<unknown>): PopoverState {
  const state = popovers.get(suggest);
  if (!state) throw new Error('PopoverSuggest ohne Popover: Konstruktor nicht gelaufen.');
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
  state.values = values;
  state.anchor = anchor;
  state.popover.show(values, anchor);
}

/**
 * Basis schwebender Vorschlagslisten (Bauplan 6.2, Stufe 1). Darstellung, Tasten und Position
 * kommen aus {@link SuggestPopover} in API v2; `scope` ist dessen Bereich, Elternbereich ist der
 * übergebene oder der der App.
 */
export abstract class PopoverSuggest<T> {
  app: App;
  scope: Scope;

  constructor(app: App, scope?: Scope) {
    this.app = app;
    const { document, keymap } = workbenchOf(app);
    const popover = new SuggestPopover<T>({
      document,
      keymap,
      parentScope: scope ?? keymap.rootScope,
      render: (value, el) => this.renderSuggestion(value, el),
      choose: (value, event) => this.selectSuggestion(value, event),
    });
    this.scope = popover.scope;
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

  onHistoryBack(): void {
    this.close();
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
