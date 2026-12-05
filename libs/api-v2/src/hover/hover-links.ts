import { Emitter, type Unsubscribe } from '@mycel/core';
import { toDisposable, type Disposable } from '../lifecycle/disposable';

/** Etwas, das ein Hover-Popover besitzen kann, wie `HoverParent` in `obsidian.d.ts`. */
export interface HoverParent {
  /** Das offene Popover dieses Elternteils; ein neues schließt das alte. */
  hoverPopover: PopoverHandle | null;
}

/** Was ein Elternteil von seinem Popover braucht: es schließen können. */
export interface PopoverHandle {
  hide(): void;
}

/** Eine Quelle von Hover-Links, wie `HoverLinkSource` in `obsidian.d.ts`. */
export interface HoverLinkSource {
  /** Name in den Einstellungen der Seitenvorschau. */
  readonly display: string;
  /** Ob die Vorschau nur mit gedrückter Strg- bzw. ⌘-Taste erscheint. */
  readonly defaultMod: boolean;
}

/** Daten des Ereignisses `hover-link`, wie Plugins sie an `workspace.trigger` übergeben. */
export interface HoverLinkEvent {
  readonly event: MouseEvent;
  /** ID der Quelle, etwa `preview` oder die ID eines Plugins. */
  readonly source: string;
  readonly hoverParent: HoverParent;
  /** Element, an dem die Vorschau hängt; ohne Element an der Mausposition. */
  readonly targetEl: HTMLElement | null;
  readonly linktext: string;
  readonly sourcePath?: string;
  /** Zusätzlicher Zustand der Quelle, etwa `{ scroll: 12 }`. */
  readonly state?: Readonly<Record<string, unknown>>;
}

/**
 * Kanal für Hover-Links (Bauplan 5, P2: Seitenvorschau). Quellen wie die Leseansicht, der Editor
 * oder Plugins melden hierüber, dass die Maus auf einem Link steht; die Seitenvorschau hört zu
 * und öffnet ein {@link HoverPopover}. Die Kompatibilitätsschicht bildet `workspace.trigger(
 * 'hover-link', …)` und `registerHoverLinkSource` darauf ab.
 */
export class HoverLinks {
  private readonly sources = new Map<string, HoverLinkSource>();
  private readonly events: Emitter<HoverLinkEvent>;

  constructor(onError?: (error: unknown) => void) {
    this.events = new Emitter(onError);
  }

  /** Meldet eine Quelle an; eine spätere Anmeldung mit derselben ID ersetzt die frühere. */
  registerSource(id: string, source: HoverLinkSource): Disposable {
    this.sources.set(id, source);
    return toDisposable(() => {
      if (this.sources.get(id) === source) this.sources.delete(id);
    });
  }

  /** Meldet die Quelle mit dieser ID ab, gleich wer sie angemeldet hat. */
  unregisterSource(id: string): void {
    this.sources.delete(id);
  }

  getSource(id: string): HoverLinkSource | null {
    return this.sources.get(id) ?? null;
  }

  /** Alle angemeldeten Quellen mit ID, in Anmeldereihenfolge. */
  listSources(): [string, HoverLinkSource][] {
    return [...this.sources];
  }

  trigger(event: HoverLinkEvent): void {
    this.events.emit(event);
  }

  on(listener: (event: HoverLinkEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }
}

/**
 * Ruft `onHover`, sobald die Maus auf einen internen Link (`a.internal-link`) in `root` kommt;
 * Bewegungen innerhalb desselben Links zählen nicht erneut. Liefert eine Funktion zum Abmelden.
 */
export function watchInternalLinkHover(
  root: HTMLElement,
  onHover: (event: MouseEvent, linkEl: HTMLElement, linktext: string) => void,
): () => void {
  const listener = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const linkEl = target?.closest?.<HTMLElement>('a.internal-link');
    if (!linkEl || !root.contains(linkEl)) return;
    const from = event.relatedTarget as Node | null;
    if (from && linkEl.contains(from)) return;
    const linktext = linkEl.dataset['href'] ?? linkEl.getAttribute('href') ?? '';
    if (linktext !== '') onHover(event, linkEl, linktext);
  };
  root.addEventListener('mouseover', listener);
  return () => root.removeEventListener('mouseover', listener);
}
