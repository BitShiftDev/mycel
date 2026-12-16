import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { RenderedBlockWidget, touchesSelection, type RenderedBlockContext } from './rendered-block';

/** Erste Zeile eines Callouts: `> [!note]`, auch mit Metadaten, Faltzeichen und Titel. */
const CALLOUT_HEADER = /^ {0,3}>[ \t]?\[![^\]\s|]+/;

/** Was die Darstellung eines Callouts im Editor von der View braucht. */
export type CalloutPreviewContext = RenderedBlockContext;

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
    const widget = new RenderedBlockWidget(
      state.sliceDoc(first.from, to),
      sourcePath,
      context,
      'cm-callout',
      0,
      revealSource,
    );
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
