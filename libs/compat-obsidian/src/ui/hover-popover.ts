import { HoverPopover as PopoverRuntime, type PopoverState } from '@mycel/api-v2';
import { Component } from '../api/component';

/** Etwas, das ein Hover-Popover besitzen kann (`HoverParent` in `obsidian.d.ts`). */
export interface HoverParent {
  hoverPopover: { hide(): void } | null;
}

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
 * Schließen. `state` liefert den Zustand von API v2 (`waiting`, `shown`, `hidden`); die Werte von
 * `PopoverState` legt `obsidian.d.ts` nicht fest.
 */
export class HoverPopover extends Component {
  readonly hoverEl: HTMLElement;
  /** Verschachteltes Popover, etwa zu einem Link in dieser Vorschau. */
  hoverPopover: { hide(): void } | null = null;
  readonly #runtime: PopoverRuntime;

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
    return this.#runtime.state;
  }

  /** Schließt das Popover; danach ist die Komponente entladen. */
  hide(): void {
    this.#runtime.hide();
  }
}
