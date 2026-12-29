import { deviceKind } from '@mycel/core';
import { formatHotkey } from '../keymap/hotkey';
import type { CommandRegistry } from '../commands/command-registry';
import { type Disposable, toDisposable } from '../lifecycle/disposable';

/** Wo ein Tooltip relativ zu seinem Element steht; wie `TooltipPlacement` in `obsidian.d.ts`. */
export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

/** Millisekunden bis zum Erscheinen beim Überfahren mit der Maus. */
export const TOOLTIP_DELAY = 350;
/** Millisekunden bis zum Erscheinen bei Tastaturfokus; wer mit Tab wandert, soll nicht warten. */
export const TOOLTIP_FOCUS_DELAY = 120;
/** Innerhalb dieser Zeit nach einem Tooltip erscheint der nächste sofort (Leiste mit Icons). */
export const TOOLTIP_GRACE = 500;
const GAP = 6;
const VIEWPORT_MARGIN = 6;
/** Abstand der Pfeilspitze zur Ecke, damit sie nicht über die Rundung ragt. */
const ARROW_MARGIN = 10;

/**
 * Rollen von Containern: Ein `aria-label` daran benennt einen Bereich, kein Bedienelement, und
 * soll keinen Tooltip über der ganzen Fläche auslösen. Mit `data-tooltip-position` o. Ä. ausdrücklich
 * angefordert, zeigt ein Element ihn trotzdem.
 */
const CONTAINER_ROLES = new Set([
  'application',
  'banner',
  'complementary',
  'contentinfo',
  'dialog',
  'alertdialog',
  'document',
  'form',
  'grid',
  'group',
  'list',
  'listbox',
  'log',
  'main',
  'menu',
  'menubar',
  'navigation',
  'region',
  'search',
  'status',
  'table',
  'tablist',
  'tabpanel',
  'textbox',
  'toolbar',
  'tree',
]);

const OPT_IN_ATTRIBUTES = [
  'data-tooltip-position',
  'data-tooltip-delay',
  'data-tooltip-classes',
  'data-tooltip-command',
];

/**
 * Plugins schalten Tooltips für einen Bereich mit der CSS-Variable `--no-tooltip: true` aus, etwa
 * Claudian für sein Eingabefeld und Excalidraw für seine eigenen Tooltips.
 */
function isSuppressed(target: HTMLElement): boolean {
  const style = target.ownerDocument.defaultView?.getComputedStyle(target);
  return style?.getPropertyValue('--no-tooltip').trim() === 'true';
}

export interface TooltipsOptions {
  /** Für `data-tooltip-command`: nennt das Standardkürzel des Befehls im Tooltip. */
  readonly commands?: CommandRegistry;
  /** Standard: aus `navigator` erkannt. */
  readonly isMac?: boolean;
}

/** Der Tooltip, der gerade steht oder noch aussteht. */
interface Current {
  readonly target: HTMLElement;
  readonly source: 'pointer' | 'focus';
  readonly tooltipEl: HTMLElement | null;
  readonly timer: ReturnType<typeof setTimeout> | null;
  /** Beobachtet das Dokument, solange der Tooltip steht: Verschwindet das Element, geht er mit. */
  readonly observer: MutationObserver | null;
  /** Mit {@link Tooltips.display} gezeigt: bleibt, solange die Maus über dem Element ist. */
  readonly manual?: boolean;
}

/** Wie ein von Hand gezeigter Tooltip aussieht ({@link Tooltips.display}). */
export interface TooltipDisplayOptions {
  readonly placement?: TooltipPlacement;
  readonly classes?: readonly string[];
  /** Abstand zum Element in Pixeln. */
  readonly gap?: number;
}

/**
 * Tooltips für jedes Element mit `aria-label` (Bauplan 9.1, Punkt 7). Ein Dienst für die ganze
 * App: Er hängt Listener ans Dokument, auch an Popout-Fenster, statt dass jedes Bedienelement
 * selbst einen verwaltet. Plugins, die `setTooltip` oder `aria-label` setzen, bekommen ihn ohne
 * Änderung.
 *
 * Gelesen werden die Attribute `data-tooltip-position` (`top`, `bottom`, `left`, `right`),
 * `data-tooltip-delay` (Millisekunden) und `data-tooltip-classes`; dazu `data-tooltip-command`
 * (ID eines Befehls), dessen Standardkürzel hinter dem Text steht. Der Tooltip erscheint nach
 * kurzer Verzögerung, bei Tastaturfokus ebenso, und verschwindet beim Klick, Scrollen, Ziehen
 * und mit Escape. Er sitzt im Dokument des Elements (`.tooltip` am `body`), nicht im Element,
 * damit abgeschnittene Bereiche ihn nicht kappen.
 *
 * Bewusste Abweichung vom Vorbild: Fokus per Tastatur zeigt ihn auch, und der nächste Tooltip
 * erscheint innerhalb einer halben Sekunde sofort, damit man eine Leiste voller Icons ohne
 * Warten entlangfahren kann.
 */
export class Tooltips {
  private readonly commands: CommandRegistry | undefined;
  private readonly isMac: boolean;
  private current: Current | null = null;
  private lastHiddenAt = Number.NEGATIVE_INFINITY;
  /** Nach Klick oder Escape bleibt der Tooltip dieses Elements aus, bis die Maus es verlässt. */
  private dismissed: HTMLElement | null = null;

  constructor(options: TooltipsOptions = {}) {
    this.commands = options.commands;
    this.isMac =
      options.isMac ?? (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform));
  }

  /** Das Element mit dem Tooltip, der gerade steht; für Tests. */
  get activeTooltip(): HTMLElement | null {
    return this.current?.tooltipEl ?? null;
  }

  /**
   * Zeigt sofort einen Tooltip an `target`, auch ohne `aria-label` (`displayTooltip` der
   * Plugin-API). Er verschwindet wie jeder andere: beim Verlassen des Elements, Klick, Scrollen
   * oder Escape, und wenn das Element aus dem Dokument fällt.
   */
  display(
    target: HTMLElement,
    content: string | DocumentFragment,
    options: TooltipDisplayOptions = {},
  ): void {
    this.hide();
    this.dismissed = null;
    if (!target.isConnected) return;
    const tooltipEl = this.render(target, content, {
      placement: options.placement ?? placementOf(target),
      classes: options.classes ?? [],
      gap: options.gap ?? GAP,
    });
    if (!tooltipEl) return;
    this.current = {
      target,
      source: 'pointer',
      tooltipEl,
      timer: null,
      observer: this.watch(target),
      manual: true,
    };
  }

  /** Lauscht in einem Dokument, auch in Popout-Fenstern. */
  attach(document: Document): Disposable {
    // Ein Finger schwebt nicht, und nach einem Tipp bliebe der Hinweis über dem Inhalt stehen.
    if (deviceKind() !== 'desktop') return toDisposable(() => undefined);
    const on = <K extends keyof DocumentEventMap>(
      type: K,
      listener: (event: DocumentEventMap[K]) => void,
    ) => {
      document.addEventListener(type, listener, true);
      return () => document.removeEventListener(type, listener, true);
    };
    const stops = [
      on('mouseover', (event) => this.onOver(event)),
      on('mouseout', (event) => {
        if (!event.relatedTarget) this.hide();
      }),
      on('focusin', (event) => this.onFocus(event)),
      on('focusout', (event) => {
        if (this.current?.source === 'focus' && event.target === this.current.target) this.hide();
      }),
      on('mousedown', () => this.dismiss()),
      on('click', () => this.dismiss()),
      on('contextmenu', () => this.dismiss()),
      on('dragstart', () => this.dismiss()),
      on('wheel', () => this.dismiss()),
      on('scroll', () => this.dismiss()),
      on('keydown', (event) => {
        if (event.key === 'Escape') this.dismiss();
      }),
    ];
    return toDisposable(() => {
      for (const stop of stops) stop();
      this.hide();
    });
  }

  /** Wie `hide`, aber der Tooltip kommt am selben Element nicht wieder, bis die Maus es verlässt. */
  private dismiss(): void {
    if (this.current) this.dismissed = this.current.target;
    this.hide();
  }

  /** Blendet den Tooltip aus und bricht einen ausstehenden ab. */
  hide(): void {
    const current = this.current;
    if (!current) return;
    this.current = null;
    if (current.timer !== null) clearTimeout(current.timer);
    current.observer?.disconnect();
    if (current.tooltipEl) {
      current.tooltipEl.remove();
      this.lastHiddenAt = Date.now();
    }
  }

  private onOver(event: MouseEvent): void {
    const current = this.current;
    // Von Hand gezeigt: Bewegungen innerhalb des Elements lassen ihn stehen.
    if (current?.manual && event.target instanceof Node && current.target.contains(event.target)) {
      return;
    }
    const target = this.targetOf(event.target);
    if (target !== this.dismissed) this.dismissed = null;
    if (target && (target === this.current?.target || target === this.dismissed)) return;
    this.hide();
    if (target) this.schedule(target, 'pointer');
  }

  private onFocus(event: FocusEvent): void {
    const target = this.targetOf(event.target);
    if (!target || target === this.current?.target || target === this.dismissed) return;
    // Mausklicks fokussieren auch; dort bleibt der Tooltip dem Überfahren überlassen.
    if (!focusIsVisible(target) || isTextEntry(target)) return;
    this.hide();
    this.schedule(target, 'focus');
  }

  /** Das nächste Element mit `aria-label`, das ein Bedienelement ist und keinen Container benennt. */
  private targetOf(node: EventTarget | null): HTMLElement | null {
    const start = node instanceof Element ? node : null;
    let el = start?.closest<HTMLElement>('[aria-label]') ?? null;
    while (el) {
      if (el.classList.contains('tooltip')) return null;
      if (el.getAttribute('aria-label')?.trim() && this.qualifies(el)) return el;
      // Ein Container mit Label ist kein Ziel, ein Element darunter oder darüber kann eines sein.
      el = el.parentElement?.closest<HTMLElement>('[aria-label]') ?? null;
    }
    return null;
  }

  private qualifies(el: HTMLElement): boolean {
    if (OPT_IN_ATTRIBUTES.some((name) => el.hasAttribute(name))) return true;
    return !CONTAINER_ROLES.has(el.getAttribute('role') ?? '');
  }

  private schedule(target: HTMLElement, source: 'pointer' | 'focus'): void {
    const own = Number.parseInt(target.getAttribute('data-tooltip-delay') ?? '', 10);
    let delay = Number.isFinite(own) ? Math.max(0, own) : defaultDelay(source);
    if (Date.now() - this.lastHiddenAt < TOOLTIP_GRACE) delay = Math.min(delay, 0);
    if (delay === 0) {
      this.current = { target, source, tooltipEl: null, timer: null, observer: null };
      this.show(target, source);
      return;
    }
    const timer = setTimeout(() => {
      if (this.current?.target === target) this.show(target, source);
    }, delay);
    this.current = { target, source, tooltipEl: null, timer, observer: null };
  }

  private show(target: HTMLElement, source: 'pointer' | 'focus'): void {
    const label = target.getAttribute('aria-label')?.trim();
    if (!label || !target.isConnected || isSuppressed(target)) {
      this.current = null;
      return;
    }
    const tooltipEl = this.render(target, label, {
      placement: placementOf(target),
      classes: (target.getAttribute('data-tooltip-classes') ?? '').split(/\s+/),
      gap: GAP,
      hotkey: this.hotkeyOf(target),
    });
    this.current = { target, source, tooltipEl, timer: null, observer: this.watch(target) };
  }

  /** Baut den Tooltip am `body` des Dokuments und setzt ihn neben das Element. */
  private render(
    target: HTMLElement,
    content: string | DocumentFragment,
    options: {
      placement: TooltipPlacement;
      classes: readonly string[];
      gap: number;
      hotkey?: string | null;
    },
  ): HTMLElement | null {
    const document = target.ownerDocument;
    if (!document.body) return null;
    const tooltipEl = document.createElement('div');
    tooltipEl.className = 'tooltip';
    tooltipEl.setAttribute('role', 'tooltip');
    for (const name of options.classes) {
      if (name) tooltipEl.classList.add(name);
    }
    const arrowEl = document.createElement('div');
    arrowEl.className = 'tooltip-arrow';
    const textEl = document.createElement('span');
    textEl.className = 'tooltip-text';
    if (typeof content === 'string') textEl.textContent = content;
    else textEl.append(content);
    tooltipEl.append(arrowEl, textEl);
    if (options.hotkey) {
      const keysEl = document.createElement('kbd');
      keysEl.className = 'tooltip-hotkey';
      keysEl.textContent = options.hotkey;
      tooltipEl.append(keysEl);
    }
    document.body.append(tooltipEl);
    place(tooltipEl, arrowEl, target, options.placement, options.gap);
    return tooltipEl;
  }

  /** Verschwindet das Element (Ansicht neu gebaut, Tab geschlossen), geht der Tooltip mit. */
  private watch(target: HTMLElement): MutationObserver {
    const document = target.ownerDocument;
    const View = document.defaultView?.MutationObserver ?? MutationObserver;
    const observer = new View(() => {
      if (!target.isConnected) this.hide();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return observer;
  }

  private hotkeyOf(target: HTMLElement): string | null {
    const id = target.getAttribute('data-tooltip-command');
    const hotkey = id ? this.commands?.hotkeysOf(id)[0] : undefined;
    return hotkey ? formatHotkey(hotkey, this.isMac) : null;
  }
}

function defaultDelay(source: 'pointer' | 'focus'): number {
  return source === 'focus' ? TOOLTIP_FOCUS_DELAY : TOOLTIP_DELAY;
}

function focusIsVisible(el: HTMLElement): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

function isTextEntry(el: HTMLElement): boolean {
  return el.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}

function placementOf(target: HTMLElement): TooltipPlacement {
  const value = target.getAttribute('data-tooltip-position');
  return value === 'top' || value === 'left' || value === 'right' ? value : 'bottom';
}

const OPPOSITE: Readonly<Record<TooltipPlacement, TooltipPlacement>> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/**
 * Setzt den Tooltip neben das Element. Fehlt auf der gewünschten Seite der Platz und ist er auf
 * der gegenüberliegenden vorhanden, wechselt er die Seite; quer dazu bleibt er im Fenster.
 */
function place(
  tooltipEl: HTMLElement,
  arrowEl: HTMLElement,
  target: HTMLElement,
  wanted: TooltipPlacement,
  gap: number,
): void {
  const view = target.ownerDocument.defaultView;
  const width = view?.innerWidth ?? 0;
  const height = view?.innerHeight ?? 0;
  const anchor = target.getBoundingClientRect();
  tooltipEl.style.left = '0px';
  tooltipEl.style.top = '0px';
  const own = tooltipEl.getBoundingClientRect();

  const fits = (side: TooltipPlacement): boolean => {
    switch (side) {
      case 'top':
        return anchor.top - gap - own.height >= VIEWPORT_MARGIN;
      case 'bottom':
        return anchor.bottom + gap + own.height <= height - VIEWPORT_MARGIN;
      case 'left':
        return anchor.left - gap - own.width >= VIEWPORT_MARGIN;
      case 'right':
        return anchor.right + gap + own.width <= width - VIEWPORT_MARGIN;
    }
  };
  const side = fits(wanted) || !fits(OPPOSITE[wanted]) ? wanted : OPPOSITE[wanted];
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, Math.max(min, max)));

  let left: number;
  let top: number;
  if (side === 'top' || side === 'bottom') {
    left = clamp(
      anchor.left + anchor.width / 2 - own.width / 2,
      VIEWPORT_MARGIN,
      width - own.width - VIEWPORT_MARGIN,
    );
    top = side === 'top' ? anchor.top - gap - own.height : anchor.bottom + gap;
    arrowEl.style.left = `${clamp(anchor.left + anchor.width / 2 - left, ARROW_MARGIN, own.width - ARROW_MARGIN)}px`;
    arrowEl.style.top = '';
  } else {
    top = clamp(
      anchor.top + anchor.height / 2 - own.height / 2,
      VIEWPORT_MARGIN,
      height - own.height - VIEWPORT_MARGIN,
    );
    left = side === 'left' ? anchor.left - gap - own.width : anchor.right + gap;
    arrowEl.style.top = `${clamp(anchor.top + anchor.height / 2 - top, ARROW_MARGIN, own.height - ARROW_MARGIN)}px`;
    arrowEl.style.left = '';
  }
  tooltipEl.classList.remove('mod-top', 'mod-bottom', 'mod-left', 'mod-right');
  tooltipEl.classList.add(`mod-${side}`);
  tooltipEl.style.left = `${Math.round(left)}px`;
  tooltipEl.style.top = `${Math.round(top)}px`;
}
