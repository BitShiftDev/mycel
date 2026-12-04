import { syntaxTree } from '@codemirror/language';
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { mathSource } from '../syntax/math-source';
import { MycelNode } from '../syntax/mycel-syntax';
import type { DocRange } from './live-preview';

/** Ein gefärbtes Stück eines Codeblocks; Offsets relativ zum Code. */
export interface CodeToken {
  readonly from: number;
  readonly to: number;
  readonly className: string;
}

/**
 * Was die Live Preview nicht selbst kann und der Aufrufer mitbringt: Formeln, Diagramme und
 * Syntaxfarben kommen aus Bibliotheken, die erst bei Bedarf laden (Bauplan 5, P4).
 */
export interface RichRenderer {
  /** Element für eine Formel; darf sich nachträglich füllen. */
  math(source: string, display: boolean, document: Document): HTMLElement;
  /** Element für ein Mermaid-Diagramm; darf sich nachträglich füllen. */
  diagram(source: string, document: Document): HTMLElement;
  /**
   * Tokens eines Codeblocks; `null`, solange die Färbung noch lädt. Dann ruft der Renderer
   * `ready`, sobald sich ein neuer Versuch lohnt.
   */
  tokenize(code: string, language: string, ready: () => void): readonly CodeToken[] | null;
  /** Meldet, dass Dargestelltes veraltet ist, etwa nach einem Themewechsel. */
  generation(): number;
}

const DIAGRAM_LANGUAGE = 'mermaid';

/** Fordert neue Dekorationen an, etwa wenn die Färbung fertig geladen ist. */
const refresh = StateEffect.define<null>();

class MathWidget extends WidgetType {
  constructor(
    private readonly renderer: RichRenderer,
    readonly source: string,
    readonly display: boolean,
  ) {
    super();
  }

  override eq(other: MathWidget): boolean {
    return other.source === this.source && other.display === this.display;
  }

  toDOM(view: EditorView): HTMLElement {
    const el = this.renderer.math(this.source, this.display, view.dom.ownerDocument);
    el.classList.add('cm-math-preview');
    return el;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** Gerenderter Block anstelle (oder unterhalb) seines Quelltexts. */
class BlockWidget extends WidgetType {
  constructor(
    private readonly renderer: RichRenderer,
    readonly kind: 'math' | 'diagram',
    readonly source: string,
    readonly generation: number,
  ) {
    super();
  }

  override eq(other: BlockWidget): boolean {
    return (
      other.kind === this.kind &&
      other.source === this.source &&
      other.generation === this.generation
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const document = view.dom.ownerDocument;
    const wrapper = document.createElement('div');
    wrapper.className = `cm-embed-block cm-preview-${this.kind}`;
    wrapper.append(
      this.kind === 'math'
        ? this.renderer.math(this.source, true, document)
        : this.renderer.diagram(this.source, document),
    );
    return wrapper;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/** Sprache und Inhalt eines Codeblocks; `null` ohne Inhalt. */
function fencedCode(
  state: EditorState,
  node: SyntaxNode,
): { language: string; code: string; from: number; closed: boolean } | null {
  const info = node.getChild('CodeInfo');
  if (!info) return null;
  const language = state.sliceDoc(info.from, info.to).trim().split(/\s+/)[0] ?? '';
  const first = state.doc.lineAt(node.from);
  const closed = node.getChildren('CodeMark').length > 1;
  const last = state.doc.lineAt(node.to).number - (closed ? 1 : 0);
  if (language === '' || last <= first.number) return null;
  const from = state.doc.line(first.number + 1).from;
  return { language, code: state.sliceDoc(from, state.doc.line(last).to), from, closed };
}

/**
 * Formelblöcke und Diagramme: Ohne Cursor darin ersetzt die Darstellung den Quelltext; beim
 * Bearbeiten steht sie darunter, damit man das Ergebnis beim Tippen sieht.
 *
 * Nur oberste Blöcke: In Zitaten und Listen gehören Zeichen am Zeilenanfang nicht zum Block, ein
 * Ersatz über ganze Zeilen würde sie mit verschlucken.
 */
export function buildBlockPreviews(state: EditorState, renderer: RichRenderer): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    let kind: 'math' | 'diagram';
    let source: string;
    if (node.name === MycelNode.BlockMath) {
      kind = 'math';
      source = mathSource(state.doc.toString(), node);
    } else if (node.name === 'FencedCode') {
      const block = fencedCode(state, node);
      if (!block || block.language.toLowerCase() !== DIAGRAM_LANGUAGE) continue;
      kind = 'diagram';
      source = block.code;
    } else continue;
    if (source.trim() === '') continue;
    const from = state.doc.lineAt(node.from).from;
    const to = state.doc.lineAt(node.to).to;
    const widget = new BlockWidget(renderer, kind, source, renderer.generation());
    decorations.push(
      touchesSelection(state, from, to)
        ? Decoration.widget({ widget, block: true, side: 1 }).range(to)
        : Decoration.replace({ widget, block: true }).range(from, to),
    );
  }
  return Decoration.set(decorations);
}

/** Formeln im Text und Syntaxfarben in Codeblöcken für die sichtbaren Bereiche. */
export function buildCodeTokens(
  state: EditorState,
  renderer: RichRenderer,
  ranges: readonly DocRange[],
  ready: () => void,
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  for (const { from, to } of ranges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (ref) => {
        if (ref.name === MycelNode.InlineMath) {
          const line = state.doc.lineAt(ref.from);
          // Ersatz über Zeilenumbrüche darf nicht aus einem ViewPlugin kommen.
          if (ref.to > line.to || touchesSelection(state, ref.from, ref.to)) return false;
          const source = mathSource(state.doc.toString(), ref.node);
          const display = state.sliceDoc(ref.from, ref.from + 2) === '$$';
          const widget = new MathWidget(renderer, source, display);
          decorations.push(Decoration.replace({ widget }).range(ref.from, ref.to));
          return false;
        }
        if (ref.name !== 'FencedCode') return undefined;
        // In Zitaten stehen `>` zwischen den Zeilen; die würden mitgefärbt.
        if (ref.node.parent?.name !== 'Document') return false;
        const block = fencedCode(state, ref.node);
        if (!block) return false;
        for (const token of renderer.tokenize(block.code, block.language, ready) ?? []) {
          if (token.to <= token.from) continue;
          decorations.push(
            Decoration.mark({ class: token.className }).range(
              block.from + token.from,
              block.from + token.to,
            ),
          );
        }
        return false;
      },
    });
  }
  return Decoration.set(decorations, true);
}

function needsUpdate(update: ViewUpdate): boolean {
  return (
    update.docChanged ||
    update.selectionSet ||
    update.viewportChanged ||
    syntaxTree(update.startState) !== syntaxTree(update.state) ||
    update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refresh)))
  );
}

/** Ein Klick in einen ersetzten Block setzt den Cursor hinein und zeigt den Quelltext. */
function revealSource(event: MouseEvent, view: EditorView): boolean {
  const target = event.target as Element | null;
  const block = target?.closest?.('.cm-embed-block');
  if (!block) return false;
  event.preventDefault();
  view.dispatch({ selection: { anchor: view.posAtDOM(block) } });
  view.focus();
  return true;
}

/**
 * Formeln, Diagramme und Syntaxfarben in der Live Preview (Bauplan 5, P4). `onRefresh` meldet
 * eine Funktion an, die Neuzeichnen anfordert, etwa nach einem Themewechsel.
 */
export function richPreview(
  renderer: RichRenderer,
  onRefresh?: (redraw: () => void) => () => void,
): Extension {
  const blocks = StateField.define<DecorationSet>({
    create: (state) => buildBlockPreviews(state, renderer),
    update(value, tr) {
      if (
        tr.docChanged ||
        tr.selection ||
        syntaxTree(tr.startState) !== syntaxTree(tr.state) ||
        tr.effects.some((effect) => effect.is(refresh))
      ) {
        return buildBlockPreviews(tr.state, renderer);
      }
      return value;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
  const inline = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private destroyed = false;
      private readonly stop: (() => void) | undefined;
      private readonly redraw: () => void;

      constructor(view: EditorView) {
        this.redraw = () => {
          if (!this.destroyed) view.dispatch({ effects: refresh.of(null) });
        };
        this.stop = onRefresh?.(this.redraw);
        this.decorations = buildCodeTokens(view.state, renderer, view.visibleRanges, this.redraw);
      }

      update(update: ViewUpdate): void {
        if (needsUpdate(update)) {
          this.decorations = buildCodeTokens(
            update.state,
            renderer,
            update.view.visibleRanges,
            this.redraw,
          );
        }
      }

      destroy(): void {
        this.destroyed = true;
        this.stop?.();
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
      eventHandlers: { mousedown: revealSource },
    },
  );
  return [blocks, inline];
}
