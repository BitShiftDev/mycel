import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { HoverParent } from '../hover/hover-links';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import type { RenderChild } from '../markdown/post-processors';

/** Erste Zeile eines Callouts: `> [!note]`, auch mit Metadaten, Faltzeichen und Titel. */
const CALLOUT_HEADER = /^ {0,3}>[ \t]?\[![^\]\s|]+/;

/** Was die Darstellung eines Callouts im Editor von der View braucht. */
export interface CalloutPreviewContext {
  readonly renderer: MarkdownRenderService;
  /** Pfad der Notiz im Editor; Links im Callout gelten relativ dazu. */
  readonly sourcePath: () => string;
  /** Besitzer der Seitenvorschau von Links im Callout. */
  readonly hoverParent: HoverParent;
}

/** Kinder, die Post-Processor an ein gerendertes Callout hängen; sie gehen mit seinem DOM. */
const childrenOf = new WeakMap<HTMLElement, RenderChild[]>();

/**
 * Gerendertes Callout anstelle seines Quelltexts. Es nutzt denselben Dienst wie die Leseansicht,
 * damit Icons, Links, Einbettungen und Post-Processor von Plugins gleich aussehen.
 */
class CalloutWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly sourcePath: string,
    private readonly context: CalloutPreviewContext,
  ) {
    super();
  }

  override eq(other: CalloutWidget): boolean {
    return other.source === this.source && other.sourcePath === this.sourcePath;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = view.dom.ownerDocument.createElement('div');
    // `markdown-rendered`, damit Inhalt im Callout aussieht wie in der Leseansicht.
    wrapper.className = 'cm-embed-block cm-callout markdown-rendered';
    const children: RenderChild[] = [];
    childrenOf.set(wrapper, children);
    const owner = {
      addChild(child: RenderChild) {
        children.push(child);
        child.load();
      },
    };
    void this.context.renderer
      .render(this.source, wrapper, this.sourcePath, owner, {
        hoverParent: this.context.hoverParent,
      })
      .catch((error: unknown) => console.error('Callout nicht darstellbar:', error))
      // Die Höhe steht erst nach dem Rendern fest; ohne neue Messung stimmen Klickpositionen
      // unterhalb des Callouts nicht.
      .finally(() => view.requestMeasure());
    wrapper.addEventListener('mousedown', (event) => revealSource(event, view, wrapper));
    return wrapper;
  }

  override destroy(dom: HTMLElement): void {
    for (const child of (childrenOf.get(dom) ?? []).splice(0).reverse()) {
      try {
        child.unload();
      } catch (error) {
        console.error('Entladen im Callout fehlgeschlagen:', error);
      }
    }
  }
}

/**
 * Klick in ein Callout setzt den Cursor ans Ende seiner ersten Zeile; dann steht der Quelltext
 * da. Links öffnen und faltbare Titel klappen weiter wie in der Leseansicht.
 */
function revealSource(event: MouseEvent, view: EditorView, wrapper: HTMLElement): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest?.('a, .callout.is-collapsible > .callout-title')) return;
  event.preventDefault();
  const line = view.state.doc.lineAt(view.posAtDOM(wrapper));
  view.dispatch({ selection: { anchor: line.to } });
  view.focus();
}

function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

/**
 * Ersetzt oberste Callouts durch ihre Darstellung, solange die Auswahl sie nicht berührt (Bauplan
 * 5, P4: Callouts in der Live Preview). Callouts in Listen oder anderen Zitaten bleiben Quelltext:
 * Ein Ersatz über ganze Zeilen würde Zeichen davor mit verschlucken.
 */
export function buildCalloutPreviews(
  state: EditorState,
  context: CalloutPreviewContext,
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const sourcePath = context.sourcePath();
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'Blockquote') continue;
    const first = state.doc.lineAt(node.from);
    if (!CALLOUT_HEADER.test(first.text)) continue;
    const to = state.doc.lineAt(node.to).to;
    if (touchesSelection(state, first.from, to)) continue;
    const widget = new CalloutWidget(state.sliceDoc(first.from, to), sourcePath, context);
    decorations.push(Decoration.replace({ widget, block: true }).range(first.from, to));
  }
  return Decoration.set(decorations);
}

/** Callouts in der Live Preview; Blöcke über Zeilen brauchen ein `StateField`. */
export function calloutPreview(context: CalloutPreviewContext): Extension {
  return StateField.define<DecorationSet>({
    create: (state) => buildCalloutPreviews(state, context),
    update(value, tr) {
      if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) {
        return buildCalloutPreviews(tr.state, context);
      }
      return value;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}
