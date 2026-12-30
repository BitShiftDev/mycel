import {
  EMPTY_VIEW_TYPE,
  folderOfState,
  MARKDOWN_VIEW_TYPE,
  type Disposable,
  type ViewState,
  type Workspace,
} from '@mycel/api-v2';

interface Stop {
  readonly leafId: string;
  readonly place: string;
  readonly view: ViewState;
}

const MAX_STOPS = 50;

/** Woran sich zwei Zustände als dieselbe Stelle erkennen; Cursor und Ansichtsmodus zählen nicht. */
function placeOf(view: ViewState): string {
  const file = view.state?.['file'];
  return JSON.stringify([view.type, typeof file === 'string' ? file : folderOfState(view)]);
}

/**
 * Wo der Nutzer im Hauptbereich war, für die Zurück-Taste. Ein Link ersetzt auf dem Handy den Inhalt
 * des Tabs, deshalb reicht es nicht, sich Tabs zu merken.
 */
export class ViewHistory implements Disposable {
  private readonly past: Stop[] = [];
  private current: Stop | null = null;
  private isGoingBack = false;
  /** Der letzte Schritt zurück. Schnell hintereinander gedrückt, wartet der nächste auf ihn. */
  private step: Promise<unknown> = Promise.resolve();
  private readonly stop: () => void;

  constructor(
    private readonly workspace: Workspace,
    /** Ob es eine Datei noch gibt. */
    private readonly exists: (path: string) => boolean,
    /** Der Hauptbereich zeigt eine andere Stelle als eben. */
    private readonly onMove: () => unknown,
  ) {
    this.record();
    this.stop = workspace.on(() => this.record());
  }

  dispose(): void {
    this.stop();
  }

  /** Geht zur vorigen Stelle; `false`, wenn es keine gibt. */
  back(): Promise<boolean> {
    const step = this.step.then(() => this.goBack());
    this.step = step.catch(() => undefined);
    return step;
  }

  private async goBack(): Promise<boolean> {
    for (let stop = this.past.pop(); stop; stop = this.past.pop()) {
      const leaf = this.workspace.getLeafById(stop.leafId);
      const file = stop.view.state?.['file'];
      if (!leaf || stop.place === this.current?.place) continue;
      if (typeof file === 'string' && !this.exists(file)) continue;
      this.isGoingBack = true;
      try {
        if (placeOf(leaf.getViewState()) !== stop.place) await leaf.setViewState(stop.view);
        this.workspace.setActiveLeaf(leaf);
      } finally {
        this.isGoingBack = false;
      }
      this.current = stop;
      return true;
    }
    return false;
  }

  private record(): void {
    if (this.isGoingBack) return;
    const leaf = this.workspace.getMostRecentContentLeaf();
    if (!leaf || leaf.isAwaitingView) return;
    const view = leaf.getViewState();
    // Zwischen dem Öffnen der Ansicht und dem ihrer Datei.
    if (view.type === MARKDOWN_VIEW_TYPE && !view.state?.['file']) return;
    const next = { leafId: leaf.model.id, place: placeOf(view), view };
    const previous = this.current;
    this.current = next;
    if (!previous || (previous.place === next.place && previous.leafId === next.leafId)) return;
    if (previous.view.type !== EMPTY_VIEW_TYPE) this.past.push(previous);
    if (this.past.length > MAX_STOPS) this.past.shift();
    this.onMove();
  }
}
