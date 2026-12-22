import type { CanvasNode } from '@mycel/core/canvas';
import { Keymap } from '../keymap/keymap';
import { GRID, isTypingTarget, type CanvasBoard } from './canvas-board';

/** Verschiebung der Ansicht je Tastendruck ohne Auswahl, in Bildschirmpunkten. */
const PAN_STEP = 60;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Reihenfolge für Tab: zeilenweise von oben links. */
export function readingOrder(nodes: readonly CanvasNode[]): CanvasNode[] {
  return [...nodes].sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Tasten, solange das Canvas den Fokus hat. Alles Behandelte bekommt `preventDefault`, damit die
 * Kürzel der App es nicht noch einmal sehen; der Rest läuft weiter an sie.
 */
export function handleCanvasKey(board: CanvasBoard, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || board.isReadOnly) return;
  if (isTypingTarget(event.target)) return;
  const onControl = !!(event.target as Element).closest?.('button, a');
  if (onControl && (event.key === 'Enter' || event.key === ' ')) return;
  const mod = Keymap.isModifier(event, 'Mod');
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (handleKey(board, event, mod, key)) event.preventDefault();
}

function handleKey(board: CanvasBoard, event: KeyboardEvent, mod: boolean, key: string): boolean {
  if (event.altKey) return false;
  if (mod) {
    switch (key) {
      case 'z':
        if (event.shiftKey) board.redo();
        else board.undo();
        return true;
      case 'y':
        board.redo();
        return true;
      case 'a':
        board.selectAll();
        return true;
      case 'd':
        board.duplicateSelection();
        return true;
      case 's':
        board.options.onSave();
        return true;
      default:
        return false;
    }
  }
  const arrow = ARROWS[key];
  if (arrow) {
    const [x, y] = arrow;
    const factor = event.shiftKey ? 5 : 1;
    if (board.selection.size > 0) board.nudge(x * GRID * factor, y * GRID * factor);
    else board.panBy(-x * PAN_STEP * factor, -y * PAN_STEP * factor);
    return true;
  }
  switch (key) {
    case 'Delete':
    case 'Backspace':
      board.removeSelection();
      return true;
    case 'Escape':
      if (board.selection.size === 0) return false;
      board.select([]);
      board.focus();
      return true;
    case 'Enter':
      if (board.selection.size !== 1) return false;
      board.activate([...board.selection][0] ?? '', event);
      return true;
    case 'Tab':
      return selectNext(board, event.shiftKey ? -1 : 1);
    case '+':
    case '=':
      board.zoomBy(1.25);
      return true;
    case '-':
      board.zoomBy(0.8);
      return true;
    case '0':
      board.zoomBy(1 / board.camera.zoom);
      return true;
    case '1':
    case '!':
      board.zoomToFit();
      return true;
    case ' ':
      board.setSpaceHeld(true);
      return true;
    default:
      return false;
  }
}

/**
 * Wählt die nächste Karte. Hinter der letzten (bzw. vor der ersten) bleibt die Taste unbehandelt,
 * damit der Fokus das Canvas wieder verlassen kann.
 */
function selectNext(board: CanvasBoard, step: 1 | -1): boolean {
  const order = readingOrder(board.shown.nodes);
  const [current] = board.selection.size === 1 ? board.selection : [];
  const index = order.findIndex((node) => node.id === current);
  const next = order[index < 0 ? (step === 1 ? 0 : order.length - 1) : index + step];
  if (!next) {
    board.select([]);
    return false;
  }
  board.focus();
  board.select([next.id]);
  board.reveal(next.id);
  return true;
}
