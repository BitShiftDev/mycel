import { HoverPopover as PopoverRuntime, type PopoverState as RuntimeState } from '@mycel/api-v2';
import { Component } from '../api/component';

/** Etwas, das ein Hover-Popover besitzen kann (`HoverParent` in `obsidian.d.ts`). */
export interface HoverParent {
  hoverPopover: { hide(): void } | null;
}

/**
 * Zustand eines Popovers (`PopoverState`). `obsidian.d.ts` nennt keine Werte; Plugins, die eigene
 * Popovers von `HoverPopover` ableiten (Hover Editor), vergleichen und setzen `state` mit diesen
 * vier Namen, deshalb hier wie ein TypeScript-Enum, mit Rückabbildung von Zahl auf Namen.
 */
export const PopoverState = Object.freeze({
  Showing: 0,
  Shown: 1,
  Hiding: 2,
  Hidden: 3,
  0: 'Showing',
  1: 'Shown',
  2: 'Hiding',
  3: 'Hidden',
} as const);

export type PopoverState = 0 | 1 | 2 | 3;

const STATE_OF: Readonly<Record<RuntimeState, PopoverState>> = {
  waiting: PopoverState.Showing,
  shown: PopoverState.Shown,
  hidden: PopoverState.Hidden,
};

/** Punkt in Fensterkoordinaten (`Point` in `obsidian.d.ts`). */
export interface Point {
  x: number;
  y: number;
}

/**
 * `HoverPopover` (Bauplan 6.2, Stufe 2): schwebende Vorschau, die ein Plugin selbst füllt, etwa
 * mit `popover.hoverEl.createDiv()`. Hülle um das Popover aus API v2; Erscheinen, Schließen und
 * Verschachteln regelt dieses.
 *
 * Die Komponente lädt sofort, damit Kinder (`addChild`) mit dem Popover leben, und entlädt beim
 * Schließen. `state` liefert den Zustand von API v2 als {@link PopoverState}; setzt eine
 * Unterklasse `state` selbst, gilt von da an ihr Wert.
 */
export class HoverPopover extends Component {
  readonly hoverEl: HTMLElement;
  /** Verschachteltes Popover, etwa zu einem Link in dieser Vorschau. */
  hoverPopover: { hide(): void } | null = null;
  readonly #runtime: PopoverRuntime;
  #ownState: PopoverState | null = null;

  constructor(
    parent: HoverParent,
    targetEl: HTMLElement | null,
    waitTime?: number,
    staticPos?: Point | null,
  ) {
    super();
    this.#runtime = new PopoverRuntime(parent, targetEl, {
      ...(waitTime === undefined ? {} : { waitTime }),
      staticPos: staticPos ?? null,
      document: targetEl?.ownerDocument ?? document,
    });
    // Plugins erwarten diese Hülle am Elternteil, nicht das Popover aus API v2.
    parent.hoverPopover = this;
    this.hoverEl = this.#runtime.hoverEl;
    this.#runtime.onHide(() => {
      if (parent.hoverPopover === this) parent.hoverPopover = null;
      this.hoverPopover?.hide();
      this.unload();
    });
    this.load();
  }

  get state(): PopoverState {
    return this.#ownState ?? STATE_OF[this.#runtime.state];
  }

  set state(state: PopoverState) {
    this.#ownState = state;
  }

  /** Schließt das Popover; danach ist die Komponente entladen. */
  hide(): void {
    this.#runtime.hide();
  }
}
