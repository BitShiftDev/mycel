import { t } from '@mycel/i18n';
import type { HoverParent, PopoverHandle } from './hover-links';

/** Zustand eines Popovers: wartet auf das Erscheinen, ist sichtbar oder ist geschlossen. */
export type PopoverState = 'waiting' | 'shown' | 'hidden';

/** Punkt in Fensterkoordinaten. */
export interface PopoverPoint {
  readonly x: number;
  readonly y: number;
}

/** Rechteck in Fensterkoordinaten, etwa aus `getBoundingClientRect()`. */
export interface PopoverAnchor {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface HoverPopoverOptions {
  /** Wartezeit bis zum Erscheinen in Millisekunden; Standard {@link DEFAULT_WAIT_MS}. */
  readonly waitTime?: number;
  /** Feste Stelle statt neben dem Ziel-Element. */
  readonly staticPos?: PopoverPoint | null;
  /** Dokument, falls es kein Ziel-Element gibt; sonst das des Ziels. */
  readonly document?: Document;
}

export const DEFAULT_WAIT_MS = 300;
/** So lange darf die Maus außerhalb sein, etwa auf dem Weg vom Link ins Popover. */
export const HIDE_DELAY_MS = 300;
/** Abstand zum Anker und zum Fensterrand. */
const GAP = 8;

/**
 * Stelle des Popovers: unter dem Anker, darüber, wenn unten der Platz fehlt und oben mehr ist,
 * und immer ganz im Fenster, soweit es hineinpasst.
 */
export function placePopover(
  anchor: PopoverAnchor,
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - size.height;
  const fitsBelow = below + size.height <= viewport.height - GAP;
  const roomAbove = anchor.top - GAP;
  const roomBelow = viewport.height - anchor.bottom - GAP;
  const top = fitsBelow || roomBelow >= roomAbove ? below : above;
  const clamp = (value: number, max: number) => Math.max(GAP, Math.min(value, max));
  return {
    left: clamp(anchor.left, viewport.width - size.width - GAP),
    top: clamp(top, viewport.height - size.height - GAP),
  };
}

/**
 * Schwebende Vorschau an einem Link (Bauplan 5, P2: Seitenvorschau, `HoverPopover` aus Bauplan
 * 6.2, Stufe 2). Struktur wie in Themes üblich: `.popover.hover-popover`; den Inhalt füllt, wer
 * das Popover erzeugt.
 *
 * Erscheint nach der Wartezeit, wenn die Maus so lange auf dem Ziel bleibt, und schließt, sobald
 * die Maus Ziel und Popover für {@link HIDE_DELAY_MS} verlassen hat. Ein Popover ist selbst
 * Elternteil: Links darin öffnen verschachtelte Popover, die es offen halten. Ein Klick außerhalb
 * schließt es sofort. Je Elternteil gibt es höchstens ein Popover.
 */
export class HoverPopover implements HoverParent, PopoverHandle {
  readonly hoverEl: HTMLElement;
  /** Verschachteltes Popover, etwa zu einem Link in dieser Vorschau. */
  hoverPopover: PopoverHandle | null = null;
  private currentState: PopoverState = 'waiting';
  private readonly document: Document;
  private readonly cleanups: (() => void)[] = [];
  private readonly showCallbacks: (() => void)[] = [];
  private readonly hideCallbacks: (() => void)[] = [];
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  /** Die Maus steht auf dem Ziel; zu Beginn ja, weil ein `mouseover` das Popover auslöst. */
  private onTarget: boolean;
  private onPopover = false;

  constructor(
    private readonly parent: HoverParent,
    readonly targetEl: HTMLElement | null,
    private readonly options: HoverPopoverOptions = {},
  ) {
    const document = targetEl?.ownerDocument ?? options.document;
    if (!document) throw new Error(t('pluginErrors.hoverNeedsTarget'));
    this.document = document;
    this.onTarget = targetEl !== null;
    this.hoverEl = document.createElement('div');
    this.hoverEl.className = 'popover hover-popover';

    const previous = parent.hoverPopover;
    parent.hoverPopover = this;
    if (previous && previous !== this) previous.hide();

    this.listen(this.hoverEl, 'mouseenter', () => {
      this.onPopover = true;
      this.cancelHide();
    });
    this.listen(this.hoverEl, 'mouseleave', () => {
      this.onPopover = false;
      this.scheduleHide();
    });
    if (targetEl) {
      this.listen(targetEl, 'mouseenter', () => {
        this.onTarget = true;
        this.cancelHide();
      });
      this.listen(targetEl, 'mouseleave', () => {
        this.onTarget = false;
        // Vor dem Erscheinen heißt Verlassen: doch keine Vorschau.
        if (this.currentState === 'waiting') this.hide();
        else this.scheduleHide();
      });
      // Zeichnet ein Plugin das Ziel neu oder wechselt die Notiz, kommt dafür nie ein `mouseleave`.
      this.listen(document, 'mousemove', () => {
        if (!this.onTarget || targetEl.isConnected) return;
        this.onTarget = false;
        this.scheduleHide();
      });
    }
    this.listen(document, 'pointerdown', (event) => {
      if (!this.containsTarget(event.target as Node | null)) this.hide();
    });

    this.showTimer = setTimeout(() => this.show(), options.waitTime ?? DEFAULT_WAIT_MS);
  }

  get state(): PopoverState {
    return this.currentState;
  }

  /** Läuft, sobald das Popover sichtbar wird. */
  onShow(callback: () => void): void {
    if (this.currentState === 'shown') callback();
    else if (this.currentState === 'waiting') this.showCallbacks.push(callback);
  }

  /** Läuft beim Schließen; ist es schon geschlossen, sofort. */
  onHide(callback: () => void): void {
    if (this.currentState === 'hidden') callback();
    else this.hideCallbacks.push(callback);
  }

  /** Ob die Maus auf Ziel, Popover oder einem verschachtelten Popover steht. */
  isHovered(): boolean {
    const child = this.hoverPopover;
    return this.onTarget || this.onPopover || (child instanceof HoverPopover && child.isHovered());
  }

  /** Setzt das Popover neu, etwa nachdem sein Inhalt fertig geladen ist. */
  reposition(): void {
    if (this.currentState !== 'shown') return;
    const view = this.document.defaultView;
    const style = this.hoverEl.style;
    style.position = 'fixed';
    const { width, height } = this.hoverEl.getBoundingClientRect();
    const staticPos = this.options.staticPos;
    const anchor: PopoverAnchor = staticPos
      ? { left: staticPos.x, right: staticPos.x, top: staticPos.y, bottom: staticPos.y }
      : (this.targetEl?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 });
    const { left, top } = placePopover(
      anchor,
      { width, height },
      {
        width: view?.innerWidth ?? Number.POSITIVE_INFINITY,
        height: view?.innerHeight ?? Number.POSITIVE_INFINITY,
      },
    );
    style.left = `${Math.round(left)}px`;
    style.top = `${Math.round(top)}px`;
  }

  hide(): void {
    if (this.currentState === 'hidden') return;
    this.currentState = 'hidden';
    this.cancelHide();
    if (this.showTimer !== null) clearTimeout(this.showTimer);
    this.showTimer = null;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.hoverPopover?.hide();
    this.hoverEl.remove();
    if (this.parent.hoverPopover === this) this.parent.hoverPopover = null;
    for (const callback of this.hideCallbacks.splice(0)) this.run(callback);
    // Das Elternteil ist selbst ein Popover: Steht die Maus auch dort nicht, schließt es mit.
    if (this.parent instanceof HoverPopover) this.parent.scheduleHide();
  }

  private show(): void {
    this.showTimer = null;
    if (this.currentState !== 'waiting') return;
    if (this.targetEl && !this.targetEl.isConnected) {
      this.hide();
      return;
    }
    this.currentState = 'shown';
    this.document.body.append(this.hoverEl);
    this.reposition();
    for (const callback of this.showCallbacks.splice(0)) this.run(callback);
  }

  private scheduleHide(): void {
    if (this.currentState === 'hidden') return;
    this.cancelHide();
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      if (!this.isHovered()) this.hide();
    }, HIDE_DELAY_MS);
  }

  private cancelHide(): void {
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }

  /** Ob ein Knoten zum Ziel, zu diesem oder zu einem verschachtelten Popover gehört. */
  private containsTarget(node: Node | null): boolean {
    if (!node) return false;
    if (this.hoverEl.contains(node) || this.targetEl?.contains(node)) return true;
    const child = this.hoverPopover;
    return child instanceof HoverPopover && child.containsTarget(node);
  }

  private listen<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Document,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
  ): void {
    const handler = listener as EventListener;
    el.addEventListener(type, handler);
    this.cleanups.push(() => el.removeEventListener(type, handler));
  }

  private run(callback: () => void): void {
    try {
      callback();
    } catch (error) {
      console.error('Fehler in einem Popover-Callback:', error);
    }
  }
}
