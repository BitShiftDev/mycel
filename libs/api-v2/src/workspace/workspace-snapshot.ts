import type { SplitDirection, WindowBounds } from '@mycel/core';

/**
 * Unveränderliche Sicht auf das Layout für die Oberfläche. Die Angular-Shell rendert daraus
 * Teilungen und Tab-Leisten und erkennt Knoten über ihre ID wieder.
 */
export interface LeafSnapshot {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  readonly viewType: string;
  readonly pinned: boolean;
  readonly active: boolean;
}

export interface TabsSnapshot {
  readonly kind: 'tabs';
  readonly id: string;
  /** Anteil am Platz der Teilung, relativ zu den Geschwistern. */
  readonly size: number;
  /** ID des sichtbaren Tabs. */
  readonly current: string | null;
  readonly leaves: readonly LeafSnapshot[];
}

export interface SplitSnapshot {
  readonly kind: 'split';
  readonly id: string;
  /** Anteil am Platz der übergeordneten Teilung, relativ zu den Geschwistern. */
  readonly size: number;
  readonly direction: SplitDirection;
  readonly children: readonly (SplitSnapshot | TabsSnapshot)[];
}

export interface DockSnapshot {
  readonly id: string;
  readonly side: 'left' | 'right';
  readonly collapsed: boolean;
  readonly size: number;
  readonly children: readonly (SplitSnapshot | TabsSnapshot)[];
}

/** Ein eigenes Fenster (Popout); `root.id` ist zugleich die ID des Fensters. */
export interface WindowSnapshot {
  readonly id: string;
  readonly bounds: WindowBounds;
  readonly root: SplitSnapshot;
}

export interface WorkspaceSnapshot {
  readonly main: SplitSnapshot;
  readonly left: DockSnapshot;
  readonly right: DockSnapshot;
  readonly windows: readonly WindowSnapshot[];
  readonly activeLeafId: string | null;
  /** Pfad der Datei im zuletzt aktiven Inhalts-Tab, für den Dateibaum. */
  readonly activeFile: string | null;
}
