import type { SplitDirection } from '@mycel/core';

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
  /** ID des sichtbaren Tabs. */
  readonly current: string | null;
  readonly leaves: readonly LeafSnapshot[];
}

export interface SplitSnapshot {
  readonly kind: 'split';
  readonly id: string;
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

export interface WorkspaceSnapshot {
  readonly main: SplitSnapshot;
  readonly left: DockSnapshot;
  readonly right: DockSnapshot;
  readonly activeLeafId: string | null;
  /** Pfad der Datei im zuletzt aktiven Tab des Hauptbereichs, für den Dateibaum. */
  readonly activeFile: string | null;
}
