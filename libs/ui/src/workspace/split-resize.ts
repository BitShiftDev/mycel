import type { SplitDirection, Workspace } from '@mycel/api-v2';

/** Kleinste Breite bzw. Höhe, die ein Bereich beim Ziehen eines Trenngriffs behält. */
export const MIN_PANE_PX = 80;

/**
 * Neue Größen zweier Nachbarn, wenn der Griff zwischen ihnen um `delta` Pixel wandert. Beide
 * behalten {@link MIN_PANE_PX}, solange zusammen genug Platz ist; die anderen bleiben gleich.
 */
export function resizeNeighbours(
  sizes: readonly number[],
  index: number,
  delta: number,
  min = MIN_PANE_PX,
): number[] {
  const before = sizes[index];
  const after = sizes[index + 1];
  if (before === undefined || after === undefined) return [...sizes];
  const total = before + after;
  const floor = Math.min(min, total / 2);
  const next = Math.max(floor, Math.min(total - floor, before + delta));
  const result = [...sizes];
  result[index] = next;
  result[index + 1] = total - next;
  return result;
}

/**
 * Beginnt das Ziehen eines Trenngriffs zwischen Kind `index` und `index + 1` einer Teilung.
 * Misst die Kinder einmal in Pixeln und meldet bei jeder Bewegung die neuen Anteile an den
 * Workspace; der speichert sie im Layout.
 */
export function startSplitResize(
  event: PointerEvent,
  workspace: Workspace,
  splitId: string,
  direction: SplitDirection,
  index: number,
): void {
  const handle = event.currentTarget;
  if (!(handle instanceof HTMLElement) || !handle.parentElement) return;
  event.preventDefault();
  const children = [...handle.parentElement.children].filter(
    (child) => !child.classList.contains('workspace-leaf-resize-handle'),
  );
  const vertical = direction === 'vertical';
  const start = children.map((child) => {
    const rect = child.getBoundingClientRect();
    return vertical ? rect.width : rect.height;
  });
  const origin = vertical ? event.clientX : event.clientY;
  handle.setPointerCapture(event.pointerId);
  handle.classList.add('is-dragging');

  const move = (moveEvent: PointerEvent) => {
    const delta = (vertical ? moveEvent.clientX : moveEvent.clientY) - origin;
    workspace.resizeSplit(splitId, resizeNeighbours(start, index, delta));
  };
  const stop = () => {
    handle.classList.remove('is-dragging');
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}
