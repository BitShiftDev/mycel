import {
  anchorPoint,
  curveBetween,
  intersects,
  moveNodes,
  nearestSide,
  OPPOSITE_SIDE,
  rectFromPoints,
  updateNode,
  withGroupMembers,
  type CanvasDocument,
  type CanvasNode,
  type CanvasPoint,
  type CanvasRect,
  type CanvasSide,
} from '@mycel/core/canvas';
import { Keymap } from '../keymap/keymap';
import type { CanvasBoard } from './canvas-board';
import type { CanvasCamera } from './canvas-camera';
import { VAULT_FILE_DRAG_TYPE } from './canvas-files';
import { isSafeUrl, type ResizeDirection } from './canvas-node-view';

/** So weit muss sich der Zeiger bewegen, bis aus einem Klick ein Zug wird. */
const DRAG_THRESHOLD = 4;

const MIN_SIZE = { width: 80, height: 60 };

/** Bedienelemente über dem Canvas; Zeigerereignisse darin sind nicht für die Fläche. */
const CHROME = '.canvas-controls, .canvas-card-menu, .canvas-menu-container, .canvas-error';

type Gesture =
  | { readonly kind: 'pan'; readonly camera: CanvasCamera }
  | {
      readonly kind: 'move';
      readonly base: CanvasDocument;
      readonly ids: ReadonlySet<string>;
      /** Die angefasste Karte; sie rastet ein, die übrigen folgen im selben Abstand. */
      readonly lead: CanvasNode;
      /** Klick ohne Zug auf eine schon gewählte Karte: danach nur noch diese. */
      readonly narrow: boolean;
    }
  | {
      readonly kind: 'resize';
      readonly base: CanvasDocument;
      readonly node: CanvasNode;
      readonly direction: ResizeDirection;
    }
  | { readonly kind: 'connect'; readonly from: { node: string; side: CanvasSide } }
  | { readonly kind: 'marquee'; readonly initial: ReadonlySet<string> };

interface ActiveGesture {
  readonly gesture: Gesture;
  readonly pointerId: number;
  readonly screen: CanvasPoint;
  readonly world: CanvasPoint;
  moved: boolean;
}

/** Neues Rechteck beim Ziehen eines Griffs; die gegenüberliegende Seite bleibt stehen. */
export function resizedRect(
  node: CanvasRect,
  direction: ResizeDirection,
  dx: number,
  dy: number,
  snap: (value: number) => number,
): CanvasRect {
  let left = node.x;
  let top = node.y;
  let right = node.x + node.width;
  let bottom = node.y + node.height;
  if (direction.includes('w')) left = Math.min(snap(left + dx), right - MIN_SIZE.width);
  if (direction.includes('e')) right = Math.max(snap(right + dx), left + MIN_SIZE.width);
  if (direction.includes('n')) top = Math.min(snap(top + dy), bottom - MIN_SIZE.height);
  if (direction.includes('s')) bottom = Math.max(snap(bottom + dy), top + MIN_SIZE.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Maus, Stift, Mausrad und Ablegen auf dem Canvas: verschieben und zoomen, Karten ziehen und in
 * der Größe ändern, verbinden, Auswahlrahmen, Doppelklick.
 */
export class CanvasPointer {
  private active: ActiveGesture | null = null;
  private spaceHeld = false;
  private targetNodeEl: HTMLElement | null = null;

  constructor(private readonly board: CanvasBoard) {
    const el = board.wrapperEl;
    el.addEventListener('pointerdown', (event) => this.down(event));
    el.addEventListener('pointermove', (event) => this.move(event));
    el.addEventListener('pointerup', (event) => this.up(event));
    el.addEventListener('pointercancel', () => this.cancel());
    el.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
    el.addEventListener('dblclick', (event) => this.doubleClick(event));
    el.addEventListener('dragover', (event) => this.dragOver(event));
    el.addEventListener('dragleave', () => el.classList.remove('is-drop-target'));
    el.addEventListener('drop', (event) => this.drop(event));
    el.addEventListener('blur', () => this.setSpaceHeld(false));
  }

  get isDragging(): boolean {
    return this.active?.moved === true;
  }

  /** Leertaste gehalten: Ziehen verschiebt überall die Ansicht. */
  setSpaceHeld(held: boolean): void {
    this.spaceHeld = held;
    this.board.wrapperEl.classList.toggle('mod-pannable', held);
  }

  /** Bricht den laufenden Zug ab, ohne etwas zu ändern. */
  cancel(): void {
    const active = this.active;
    if (!active) return;
    this.active = null;
    this.cleanUp();
    if (active.gesture.kind === 'pan') this.board.setCamera(active.gesture.camera);
    if (active.gesture.kind === 'marquee') this.board.select(active.gesture.initial);
  }

  private down(event: PointerEvent): void {
    const board = this.board;
    const target = event.target as Element;
    if (this.active || board.isReadOnly || target.closest(CHROME)) return;
    if (target.closest('.canvas-inline-input')) return;
    if (event.button === 1 || (event.button === 0 && this.spaceHeld)) {
      event.preventDefault();
      this.start(event, { kind: 'pan', camera: board.camera });
      return;
    }
    if (event.button !== 0) return;

    const nodeEl = target.closest<HTMLElement>('.canvas-node');
    const id = nodeEl?.dataset['nodeId'];
    const node = id === undefined ? null : board.node(id);
    if (node) {
      this.downOnNode(event, target, node);
      return;
    }
    const edgeId = target.closest<HTMLElement>('[data-edge-id]')?.dataset['edgeId'];
    board.endEdit(false);
    board.focus();
    if (edgeId !== undefined) {
      if (isAdditive(event)) board.toggleSelected(edgeId);
      else board.select([edgeId]);
      return;
    }
    if (isAdditive(event)) {
      this.start(event, { kind: 'marquee', initial: new Set(board.selection) });
    } else {
      if (board.selection.size > 0) board.select([]);
      this.start(event, { kind: 'pan', camera: board.camera });
    }
  }

  private downOnNode(event: PointerEvent, target: Element, node: CanvasNode): void {
    const board = this.board;
    if (board.editing === node.id && target.closest('.canvas-node-content')) return;
    board.endEdit(false);
    const direction = target.closest<HTMLElement>('[data-resize]')?.dataset['resize'];
    if (direction) {
      board.focus();
      board.select([node.id]);
      this.start(event, {
        kind: 'resize',
        base: board.history.document,
        node,
        direction: direction as ResizeDirection,
      });
      return;
    }
    const side = target.closest<HTMLElement>('[data-side]')?.dataset['side'];
    if (side) {
      board.focus();
      this.start(event, { kind: 'connect', from: { node: node.id, side: side as CanvasSide } });
      return;
    }
    // Knöpfe, Links und Felder im Inhalt bedienen sich selbst.
    if (target.closest('a, button, input, textarea, select, audio, video, summary')) return;
    if (isOnScrollbar(event, target)) return;
    board.focus();
    if (isAdditive(event)) {
      board.toggleSelected(node.id);
      return;
    }
    const wasSelected = board.selection.has(node.id);
    if (!wasSelected) board.select([node.id]);
    const base = board.history.document;
    const chosen = new Set(board.selection);
    this.start(event, {
      kind: 'move',
      base,
      ids: withGroupMembers(base, chosen),
      lead: node,
      narrow: wasSelected && chosen.size > 1,
    });
  }

  private start(event: PointerEvent, gesture: Gesture): void {
    this.active = {
      gesture,
      pointerId: event.pointerId,
      screen: { x: event.clientX, y: event.clientY },
      world: this.board.worldPoint(event),
      moved: false,
    };
  }

  private move(event: PointerEvent): void {
    this.board.pointerAt = this.board.worldPoint(event);
    const active = this.active;
    if (!active || active.pointerId !== event.pointerId) return;
    // Die Taste wurde außerhalb losgelassen, bevor der Zug den Zeiger gefangen hatte.
    if (event.buttons === 0) {
      this.up(event);
      return;
    }
    const sx = event.clientX - active.screen.x;
    const sy = event.clientY - active.screen.y;
    if (!active.moved) {
      if (Math.hypot(sx, sy) < DRAG_THRESHOLD) return;
      active.moved = true;
      // Erst jetzt fangen: Vorher gingen Klick und Doppelklick sonst an die falsche Stelle.
      const el = this.board.wrapperEl;
      if (typeof el.setPointerCapture === 'function') el.setPointerCapture(active.pointerId);
      el.classList.add(active.gesture.kind === 'pan' ? 'is-panning' : 'is-dragging');
    }
    const board = this.board;
    const gesture = active.gesture;
    const zoom = board.camera.zoom;
    const snap = (value: number) => board.snapped(value, event.altKey);
    switch (gesture.kind) {
      case 'pan':
        board.setCamera({ ...gesture.camera, x: gesture.camera.x + sx, y: gesture.camera.y + sy });
        break;
      case 'move': {
        const dx = snap(gesture.lead.x + sx / zoom) - gesture.lead.x;
        const dy = snap(gesture.lead.y + sy / zoom) - gesture.lead.y;
        board.setDraft(moveNodes(gesture.base, gesture.ids, dx, dy));
        break;
      }
      case 'resize': {
        const rect = resizedRect(gesture.node, gesture.direction, sx / zoom, sy / zoom, snap);
        board.setDraft(updateNode(gesture.base, gesture.node.id, { ...rect }));
        break;
      }
      case 'connect':
        this.previewConnection(gesture.from, board.worldPoint(event));
        break;
      case 'marquee': {
        const rect = rectFromPoints(active.world, board.worldPoint(event));
        const el = board.marqueeEl;
        el.hidden = false;
        el.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
        el.style.width = `${rect.width}px`;
        el.style.height = `${rect.height}px`;
        const inside = board.shown.nodes.filter((node) => intersects(rect, node));
        board.select([...gesture.initial, ...inside.map((node) => node.id)]);
        break;
      }
    }
  }

  private up(event: PointerEvent): void {
    const active = this.active;
    if (!active || active.pointerId !== event.pointerId) return;
    this.active = null;
    const board = this.board;
    const gesture = active.gesture;
    const draft = active.moved ? board.shown : null;
    const point = board.worldPoint(event);
    this.cleanUp();
    switch (gesture.kind) {
      case 'move':
        if (draft) board.commit(draft);
        else if (gesture.narrow) board.select([gesture.lead.id]);
        break;
      case 'resize':
        if (draft) board.commit(draft);
        break;
      case 'connect': {
        if (!active.moved) break;
        const target = board.nodeAt(point, gesture.from.node);
        if (target) {
          board.connect(gesture.from, { node: target.id, side: nearestSide(target, point) });
        } else {
          board.addConnectedCard(gesture.from, point);
        }
        break;
      }
      case 'pan':
      case 'marquee':
        break;
    }
  }

  private cleanUp(): void {
    const board = this.board;
    board.wrapperEl.classList.remove('is-panning', 'is-dragging');
    board.marqueeEl.hidden = true;
    board.edges.showDraft(null);
    this.targetNodeEl?.classList.remove('is-connect-target');
    this.targetNodeEl = null;
    board.setDraft(null);
  }

  private previewConnection(from: { node: string; side: CanvasSide }, point: CanvasPoint): void {
    const board = this.board;
    const source = board.node(from.node);
    if (!source) return;
    const target = board.nodeAt(point, from.node);
    const side = target ? nearestSide(target, point) : OPPOSITE_SIDE[from.side];
    const end = target ? anchorPoint(target, side) : point;
    board.edges.showDraft(curveBetween(anchorPoint(source, from.side), from.side, end, side));
    const el = target ? (board.view(target.id)?.el ?? null) : null;
    if (el !== this.targetNodeEl) {
      this.targetNodeEl?.classList.remove('is-connect-target');
      el?.classList.add('is-connect-target');
      this.targetNodeEl = el;
    }
  }

  /** Mausrad verschiebt, mit Strg bzw. ⌘ (auch Zwei-Finger-Zoom) zoomt es um den Zeiger. */
  private wheel(event: WheelEvent): void {
    const board = this.board;
    const target = event.target as Element;
    if (board.isReadOnly || target.closest(CHROME)) return;
    const zooming = event.ctrlKey || event.metaKey;
    if (!zooming) {
      const id = target.closest<HTMLElement>('.canvas-node')?.dataset['nodeId'];
      // Eine einzeln gewählte Karte scrollt ihren Inhalt.
      if (id !== undefined && board.selection.size === 1 && board.selection.has(id)) {
        if (board.editing === id || board.view(id)?.scrollsContent(target)) return;
      }
    }
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : 1;
    if (zooming) {
      const step = Math.max(-50, Math.min(50, event.deltaY * unit));
      board.zoomBy(Math.exp(-step / 200), board.screenPoint(event));
      return;
    }
    const sideways = event.shiftKey && event.deltaX === 0;
    board.panBy(
      -(sideways ? event.deltaY : event.deltaX) * unit,
      -(sideways ? 0 : event.deltaY) * unit,
    );
  }

  private doubleClick(event: MouseEvent): void {
    const board = this.board;
    const target = event.target as Element;
    if (board.isReadOnly || target.closest(CHROME)) return;
    if (target.closest('a, button, input, .cm-editor, .canvas-node-resizer')) return;
    const edgeId = target.closest<HTMLElement>('[data-edge-id]')?.dataset['edgeId'];
    if (edgeId !== undefined) {
      board.editEdgeLabel(edgeId);
      return;
    }
    const id = target.closest<HTMLElement>('.canvas-node')?.dataset['nodeId'];
    if (id !== undefined) board.activate(id, event);
    else board.addTextCard(board.worldPoint(event));
  }

  private dragOver(event: DragEvent): void {
    const types = event.dataTransfer?.types ?? [];
    const accepted = [VAULT_FILE_DRAG_TYPE, 'text/uri-list', 'text/plain'];
    if (this.board.isReadOnly || !accepted.some((type) => types.includes(type))) return;
    if ((event.target as Element).closest('.cm-editor')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.board.wrapperEl.classList.add('is-drop-target');
  }

  /** Dateien aus dem Vault werden Dateikarten, Adressen Weblinks, anderer Text eine Textkarte. */
  private drop(event: DragEvent): void {
    this.board.wrapperEl.classList.remove('is-drop-target');
    const data = event.dataTransfer;
    if (!data || this.board.isReadOnly || (event.target as Element).closest('.cm-editor')) return;
    const at = this.board.worldPoint(event);
    const paths = data.getData(VAULT_FILE_DRAG_TYPE).split('\n').filter(Boolean);
    const url = data
      .getData('text/uri-list')
      .split(/\r?\n/)
      .find((line) => isSafeUrl(line));
    const text = data.getData('text/plain');
    if (paths.length > 0) {
      paths.forEach((path, index) =>
        this.board.insertFile(path, { x: at.x + index * 40, y: at.y + index * 40 }),
      );
    } else if (url) {
      this.board.insertLink(url, at);
    } else if (text.trim() !== '') {
      this.board.insertText(text, at);
    } else {
      return;
    }
    event.preventDefault();
  }
}

/** Umschalt oder Strg bzw. ⌘: zur Auswahl hinzufügen. */
function isAdditive(event: MouseEvent): boolean {
  return event.shiftKey || Keymap.isModifier(event, 'Mod');
}

/** Ob der Zeiger auf dem Rollbalken eines scrollbaren Inhalts liegt. */
function isOnScrollbar(event: PointerEvent, target: Element): boolean {
  if (target.scrollHeight <= target.clientHeight) return false;
  return event.offsetX >= target.clientWidth;
}
