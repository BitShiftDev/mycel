import { Service, signal } from '@angular/core';

/** Datentyp im `DataTransfer`, an dem Ablageziele einen gezogenen Tab erkennen. */
export const TAB_DRAG_TYPE = 'application/x-mycel-leaf';

/** Wohin ein Tab über einem Inhaltsbereich abgelegt würde. */
export type DropZone = 'center' | 'left' | 'right' | 'top' | 'bottom';

/** Anteil am Rand, ab dem das Ablegen eine neue Teilung statt eines Tabs ergibt. */
const EDGE = 0.25;

/**
 * Welcher Tab gerade gezogen wird. Hauptfenster und Popouts teilen sich einen JavaScript-Kontext
 * (Bauplan 5, P1: Popout-Fenster), deshalb kennt jedes Ablageziel den Tab, auch fensterübergreifend.
 * Während `dragover` gibt der Browser die Daten selbst nicht heraus, nur ihren Typ.
 */
@Service()
export class TabDrag {
  readonly leafId = signal<string | null>(null);

  start(event: DragEvent, leafId: string): void {
    const transfer = event.dataTransfer;
    if (!transfer) return;
    transfer.effectAllowed = 'move';
    transfer.setData(TAB_DRAG_TYPE, leafId);
    this.leafId.set(leafId);
  }

  end(): void {
    this.leafId.set(null);
  }

  /** Der gezogene Tab, wenn das Ereignis zu einem Tab-Zug gehört. */
  draggedLeaf(event: DragEvent): string | null {
    const types = event.dataTransfer?.types ?? [];
    return types.includes(TAB_DRAG_TYPE) ? this.leafId() : null;
  }
}

/** Ablagezone aus der Zeigerposition im Rechteck: Ränder teilen, die Mitte legt als Tab ab. */
export function dropZoneAt(rect: DOMRect, x: number, y: number): DropZone {
  if (rect.width <= 0 || rect.height <= 0) return 'center';
  const distances: [DropZone, number][] = [
    ['left', (x - rect.left) / rect.width],
    ['right', (rect.right - x) / rect.width],
    ['top', (y - rect.top) / rect.height],
    ['bottom', (rect.bottom - y) / rect.height],
  ];
  const [zone, distance] = distances.reduce((best, item) => (item[1] < best[1] ? item : best));
  return distance < EDGE ? zone : 'center';
}

/** Einfügeposition in der Tab-Leiste: vor dem ersten Tab, dessen Mitte rechts vom Zeiger liegt. */
export function dropIndexAt(headers: readonly Element[], x: number): number {
  const index = headers.findIndex((header) => {
    const rect = header.getBoundingClientRect();
    return x < rect.left + rect.width / 2;
  });
  return index === -1 ? headers.length : index;
}

/**
 * Ob ein beendeter Zug außerhalb des Fensters losgelassen wurde, um daraus ein Popout zu machen.
 * Ohne Bildschirmkoordinaten (manche Linux-Sitzungen liefern 0/0) lieber nicht.
 */
export function droppedOutside(event: DragEvent, view: Window): boolean {
  if (event.dataTransfer?.dropEffect !== 'none') return false;
  const { screenX: x, screenY: y } = event;
  if (x === 0 && y === 0) return false;
  return (
    x < view.screenX ||
    y < view.screenY ||
    x > view.screenX + view.outerWidth ||
    y > view.screenY + view.outerHeight
  );
}
