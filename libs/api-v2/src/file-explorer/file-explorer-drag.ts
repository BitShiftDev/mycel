import { VaultFolder, type VaultEntry } from '@mycel/core';
import { VAULT_FILE_DRAG_TYPE } from '../canvas/canvas-files';
import type { FileExplorerItem } from './file-explorer-item';

/** Eigener Typ: Nur der Dateibaum selbst versteht Ziehen zum Verschieben. */
export const EXPLORER_DRAG_TYPE = 'application/x-mycel-entries';

function isFolder(entry: VaultEntry | undefined): entry is VaultFolder {
  return entry instanceof VaultFolder;
}

/** Wie lange eine zugeklappte Ordnerzeile unter dem Zeiger bleibt, bevor sie aufklappt. */
const EXPAND_DELAY_MS = 700;

export interface ExplorerDragHost {
  readonly contentEl: HTMLElement;
  /** Die Zeile unter einem Ereignis. */
  itemOfEvent(event: Event): FileExplorerItem | null;
  /** Der Stamm des Vaults als Ziel für freie Fläche. */
  readonly root: FileExplorerItem | undefined;
  itemOfPath(path: string): FileExplorerItem | undefined;
  /** Was mitwandert, wenn `item` gezogen wird: die Auswahl, falls sie `item` enthält. */
  entriesToDrag(item: FileExplorerItem): VaultEntry[];
  /** Warum die Einträge nicht in den Ordner dürfen; `null`, wenn es geht. */
  dropProblem(entries: readonly VaultEntry[], folder: VaultFolder): string | null;
  drop(entries: readonly VaultEntry[], folder: VaultFolder): void;
}

/**
 * Ziehen im Dateibaum: Einträge auf einen Ordner (oder die freie Fläche für den Stamm) ablegen
 * verschiebt sie (Bauplan 9.1, Punkt 6). Der Ordner unter dem Zeiger ist hervorgehoben, ein
 * zugeklappter klappt nach kurzer Zeit auf. Ziele, die nicht passen (der Ordner selbst, sein
 * Inneres), nehmen nichts an, das zeigt der Zeiger. Dateien tragen weiter ihren Link für Canvas
 * und Editor (`text/plain`), damit Ablegen dort wie bisher funktioniert.
 */
export class ExplorerDrag {
  private dragged: VaultEntry[] | null = null;
  private target: FileExplorerItem | null = null;
  private expandTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly host: ExplorerDragHost) {}

  /** Hängt die Listener an; liefert die Funktion, die sie wieder löst. */
  attach(): () => void {
    const { contentEl } = this.host;
    const listeners: [string, (event: never) => void][] = [
      ['dragstart', (event: DragEvent) => this.start(event)],
      ['dragover', (event: DragEvent) => this.over(event)],
      ['dragleave', (event: DragEvent) => this.leave(event)],
      ['drop', (event: DragEvent) => this.dropped(event)],
      ['dragend', () => this.clear()],
    ];
    for (const [type, listener] of listeners) {
      contentEl.addEventListener(type, listener as EventListener);
    }
    return () => {
      this.clear();
      for (const [type, listener] of listeners) {
        contentEl.removeEventListener(type, listener as EventListener);
      }
    };
  }

  private start(event: DragEvent): void {
    const item = this.host.itemOfEvent(event);
    const data = event.dataTransfer;
    if (!item || !data || item.entry.path === '/') return;
    const entries = this.host.entriesToDrag(item);
    this.dragged = entries;
    data.effectAllowed = 'copyMove';
    data.setData(EXPLORER_DRAG_TYPE, JSON.stringify(entries.map((entry) => entry.path)));
    const [only] = entries;
    if (entries.length === 1 && only && !item.isFolder) {
      data.setData(VAULT_FILE_DRAG_TYPE, only.path);
      const embed = only.name.endsWith('.md') ? '' : '!';
      data.setData('text/plain', `${embed}[[${only.path.replace(/\.md$/i, '')}]]`);
    }
  }

  /** Der Ordner, in den eine Ablage an dieser Stelle ginge: der Ordner selbst oder der der Datei. */
  private targetFolder(event: DragEvent): FileExplorerItem | undefined {
    const row = this.host.itemOfEvent(event);
    if (!row) return this.host.root;
    if (row.isFolder) return row;
    const parent = row.entry.parent;
    return parent ? this.host.itemOfPath(parent.path) : this.host.root;
  }

  private over(event: DragEvent): void {
    const dragged = this.dragged;
    const data = event.dataTransfer;
    if (!dragged || !data) return;
    const item = this.targetFolder(event);
    const folder = item?.entry;
    if (!item || !isFolder(folder) || this.host.dropProblem(dragged, folder) !== null) {
      data.dropEffect = 'none';
      this.setTarget(null);
      return;
    }
    event.preventDefault();
    data.dropEffect = 'move';
    this.setTarget(item);
  }

  private leave(event: DragEvent): void {
    const next = event.relatedTarget as Node | null;
    if (!next || !this.host.contentEl.contains(next)) this.setTarget(null);
  }

  private dropped(event: DragEvent): void {
    const dragged = this.dragged;
    const target = this.target;
    this.clear();
    if (!dragged || !target) return;
    event.preventDefault();
    const folder = target.entry;
    if (isFolder(folder)) this.host.drop(dragged, folder);
  }

  private setTarget(item: FileExplorerItem | null | undefined): void {
    const next = item ?? null;
    if (next === this.target) return;
    this.mark(this.target, false);
    clearTimeout(this.expandTimer);
    this.target = next;
    this.mark(next, true);
    if (next?.isFolder && next.collapsed) {
      this.expandTimer = setTimeout(() => next.setCollapsed(false), EXPAND_DELAY_MS);
    }
  }

  private mark(item: FileExplorerItem | null, on: boolean): void {
    if (!item) return;
    if (item.entry.path === '/') this.host.contentEl.classList.toggle('is-drop-root', on);
    else item.selfEl.classList.toggle('is-being-dragged-over', on);
  }

  private clear(): void {
    this.setTarget(null);
    this.dragged = null;
  }
}
