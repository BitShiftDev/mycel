import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  showTooltip,
  ViewPlugin,
  type Rect,
  type Tooltip,
  type ViewUpdate,
} from '@codemirror/view';
import type { FormatToolbar } from './format-toolbar';
import { focusedCell } from './edit-cell';
import { isLiteralAt } from './line-format';

/** Abstand zwischen der Leiste und dem markierten Text. */
const TEXT_GAP = 6;

/**
 * Wo die schwebende Leiste steht: über der Auswahl, sonst darunter. Passt beides nicht, weil die
 * Auswahl höher ist als die Notiz, bleibt sie oben am Rand. `null`, wenn die Auswahl nicht zu sehen
 * ist.
 */
export function placeToolbar(
  selection: Rect,
  visible: Rect,
  size: { readonly width: number; readonly height: number },
  edgeGap: number,
): { left: number; top: number } | null {
  if (selection.bottom <= visible.top || selection.top >= visible.bottom) return null;
  const above = selection.top - TEXT_GAP - size.height;
  const below = selection.bottom + TEXT_GAP;
  const hasRoomBelow = below + size.height <= visible.bottom;
  const top = above >= visible.top ? above : hasRoomBelow ? below : visible.top + TEXT_GAP;
  const maxLeft = visible.right - size.width - edgeGap;
  return { left: Math.max(visible.left + edgeGap, Math.min(selection.left, maxLeft)), top };
}

/** Der Rahmen um das Markierte; in einer Tabellenzelle ist es die Zelle. */
function selectionRect(view: EditorView, visible: Rect): Rect | null {
  const cell = focusedCell(view);
  if (cell) return cell.getBoundingClientRect();
  const { from, to } = view.state.selection.main;
  if (to < view.viewport.from || from > view.viewport.to) return null;
  // Was weit außerhalb liegt, zeichnet CodeMirror nicht; die Auswahl reicht dann über den Rand.
  const start = view.coordsAtPos(from, 1);
  const end = view.coordsAtPos(to, -1);
  return {
    left: start?.left ?? visible.left,
    right: end?.right ?? visible.right,
    top: start?.top ?? -Infinity,
    bottom: end?.bottom ?? Infinity,
  };
}

/** Wohin die Leiste rückt, solange die Auswahl aus dem Bild gerollt ist. */
const OUTSIDE = { left: 0, top: -10_000 };

/** Zeigt oder verbirgt die Leiste; alles andere ergibt sich aus der Auswahl. */
const setShown = StateEffect.define<boolean>();

/** Ob im Text etwas markiert ist, das sich formatieren lässt. */
function hasFormattableSelection(state: EditorState): boolean {
  const { from, to, empty } = state.selection.main;
  return !empty && !(isLiteralAt(state, from) && isLiteralAt(state, to));
}

/**
 * Die Leiste schwebt am markierten Text, im Text wie in Tabellenzellen. Beim Markieren mit der Maus
 * erscheint sie erst nach dem Loslassen, sonst stünde sie dem Zeiger im Weg; Escape blendet sie aus,
 * bis sich die Auswahl ändert.
 */
export function floatingToolbar(
  createToolbar: (view: EditorView) => FormatToolbar,
  edgeGap: number,
): Extension {
  let toolbar: FormatToolbar | null = null;

  const create: Tooltip['create'] = (view) => {
    const current = createToolbar(view);
    toolbar = current;
    return {
      dom: current.dom,
      // Die Leiste verkleinert sich selbst, und andere Hinweise des Editors weichen ihr nicht aus.
      resize: false,
      overlap: true,
      mount: () => current.fit(),
      update: (update) => current.update(update),
      destroy: () => {
        if (toolbar === current) toolbar = null;
        current.destroy();
      },
      getCoords: () => {
        const visible = view.scrollDOM.getBoundingClientRect();
        const selection = selectionRect(view, visible);
        const { width, height } = current.dom.getBoundingClientRect();
        const place = selection && placeToolbar(selection, visible, { width, height }, edgeGap);
        // CodeMirror setzt die Oberkante der Leiste an `bottom`.
        const { left, top } = place ?? OUTSIDE;
        return { left, right: left, top, bottom: top };
      },
    };
  };

  const tooltipAt = (state: EditorState): Tooltip => ({
    pos: state.selection.main.from,
    above: false,
    strictSide: true,
    // `getCoords` nennt die Stelle der Leiste, nicht des Textes; ob er zu sehen ist, prüft es selbst.
    clip: false,
    create,
  });

  const field = StateField.define<Tooltip | null>({
    create: () => null,
    update(value, transaction) {
      const { state } = transaction;
      for (const effect of transaction.effects) {
        if (effect.is(setShown)) return effect.value ? tooltipAt(state) : null;
      }
      if (!value || !(transaction.docChanged || transaction.selection)) return value;
      // Wer weiterschreibt, hat nichts mehr markiert; dann verschwindet sie ohne Umweg.
      return transaction.selection && state.selection.main.empty ? null : tooltipAt(state);
    },
    provide: (self) => showTooltip.from(self),
  });

  const trigger = ViewPlugin.fromClass(
    class {
      private timer = 0;
      private isPressed = false;
      private isDismissed = false;
      private release: (() => void) | null = null;

      constructor(private readonly view: EditorView) {
        for (const type of ['focusin', 'focusout', 'selectionchange']) {
          view.dom.addEventListener(type, this.onChange);
        }
        view.dom.addEventListener('mousedown', this.onPress, true);
        view.dom.addEventListener('keydown', this.onKeyDown);
        this.schedule();
      }

      update(update: ViewUpdate): void {
        if (!update.docChanged && !update.selectionSet) return;
        this.isDismissed = false;
        this.schedule();
      }

      destroy(): void {
        clearTimeout(this.timer);
        this.release?.();
        for (const type of ['focusin', 'focusout', 'selectionchange']) {
          this.view.dom.removeEventListener(type, this.onChange);
        }
        this.view.dom.removeEventListener('mousedown', this.onPress, true);
        this.view.dom.removeEventListener('keydown', this.onKeyDown);
      }

      private readonly onChange = (event: Event): void => {
        if (event.type === 'selectionchange') this.isDismissed = false;
        this.schedule();
      };

      private readonly onPress = (event: MouseEvent): void => {
        if (event.button !== 0 || toolbar?.dom.contains(event.target as Node)) return;
        const { ownerDocument } = this.view.dom;
        this.release?.();
        this.isPressed = true;
        const done = () => {
          this.release?.();
          this.schedule();
        };
        // Wird markierter Text gezogen, endet das ohne `mouseup`.
        const types = ['mouseup', 'dragend'] as const;
        for (const type of types) ownerDocument.addEventListener(type, done, true);
        this.release = () => {
          for (const type of types) ownerDocument.removeEventListener(type, done, true);
          this.release = null;
          this.isPressed = false;
        };
        this.schedule();
      };

      private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape' || toolbar?.dom.contains(event.target as Node)) return;
        this.isDismissed = true;
        this.schedule();
      };

      /** Der Fokus wechselt auch mitten in einer Änderung am Editor; dann darf er keine neue annehmen. */
      private schedule(): void {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.sync());
      }

      private sync(): void {
        // Das Menü der Leiste hat den Fokus; es gilt weiter die Auswahl, für die es aufging.
        if (toolbar?.isMenuOpen) return;
        const { view } = this;
        const isShown = view.state.field(field) !== null;
        const wanted = !this.isPressed && !this.isDismissed && this.hasSelection();
        // In einer Zelle erfährt der Editor nichts von der Auswahl; die Leiste rückt deshalb nach.
        if (wanted !== isShown || (wanted && focusedCell(view))) {
          view.dispatch({ effects: setShown.of(wanted) });
        }
      }

      private hasSelection(): boolean {
        const { view } = this;
        const { state } = view;
        if (!state.facet(EditorView.editable) || state.readOnly) return false;
        const cell = focusedCell(view);
        if (cell) return cell.selectionStart !== cell.selectionEnd;
        const focused = view.dom.ownerDocument.activeElement;
        if (focused !== view.contentDOM && !toolbar?.dom.contains(focused)) return false;
        return hasFormattableSelection(state);
      }
    },
  );

  return [field, trigger];
}
