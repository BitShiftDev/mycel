import { syntaxTree } from '@codemirror/language';
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { MycelNode } from '@mycel/markdown';
import { RenderedBlockWidget, touchesSelection, type RenderedBlockContext } from './rendered-block';

/** Was die Darstellung von Einbettungen im Editor von der View braucht. */
export type EmbedPreviewContext = RenderedBlockContext;

/** Lässt alle Einbettungen neu rendern, etwa wenn ein eingebettetes Bild neu im Vault liegt. */
const refreshEmbeds = StateEffect.define<null>();

/** `![[Bild.png]]` und `![Text](Bild.png)`. */
const EMBEDS = new Set<string>([MycelNode.Embed, 'Image']);

/** Elemente in einer Einbettung, die Klicks selbst brauchen. */
const INTERACTIVE = 'a, button, input, select, textarea, audio, video';

/**
 * Klick in eine ersetzte Einbettung setzt den Cursor ans Ende ihres Absatzes: Dann steht der
 * Quelltext da und die Darstellung darunter. Links und Bedienelemente reagieren wie in der
 * Leseansicht.
 */
function revealSource(event: MouseEvent, view: EditorView, wrapper: HTMLElement): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest?.(INTERACTIVE)) return;
  event.preventDefault();
  const line = view.state.doc.lineAt(view.posAtDOM(wrapper));
  view.dispatch({ selection: { anchor: line.to } });
  view.focus();
}

interface Span {
  readonly from: number;
  readonly to: number;
}

/** Ein Absatz, der nur aus Einbettungen besteht, auch mehreren untereinander. */
function isEmbedParagraph(
  state: EditorState,
  from: number,
  to: number,
  embeds: readonly Span[],
): boolean {
  if (embeds.length === 0) return false;
  let rest = '';
  let at = from;
  for (const embed of embeds) {
    rest += state.sliceDoc(at, embed.from);
    at = embed.to;
  }
  rest += state.sliceDoc(at, to);
  return rest.trim() === '';
}

/**
 * Oberste Absätze aus Einbettungen (Bilder, Notizen, PDFs, Bases) rendert derselbe Dienst wie
 * die Leseansicht (Bauplan 5, P4: Einbettungen in der Live Preview). Ohne Cursor darin ersetzt
 * die Darstellung den Quelltext; beim Bearbeiten steht sie darunter, damit das Bild beim Ändern
 * von Name oder Größe sichtbar bleibt.
 *
 * Einbettungen mitten im Text, in Listen und in Zitaten bleiben Quelltext: Ein Ersatz über ganze
 * Zeilen würde Zeichen davor mit verschlucken.
 */
export function buildEmbedPreviews(
  state: EditorState,
  context: EmbedPreviewContext,
  generation = 0,
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const sourcePath = context.sourcePath();
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'Paragraph') continue;
    const embeds: Span[] = [];
    let other = false;
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (EMBEDS.has(child.name)) embeds.push({ from: child.from, to: child.to });
      else other = true;
    }
    if (other || !isEmbedParagraph(state, node.from, node.to, embeds)) continue;
    const from = state.doc.lineAt(node.from).from;
    const to = state.doc.lineAt(node.to).to;
    const editing = touchesSelection(state, from, to);
    const widget = new RenderedBlockWidget(
      state.sliceDoc(from, to),
      sourcePath,
      context,
      'cm-preview-embed',
      generation,
      editing ? undefined : revealSource,
    );
    decorations.push(
      editing
        ? Decoration.widget({ widget, block: true, side: 1 }).range(to)
        : Decoration.replace({ widget, block: true }).range(from, to),
    );
  }
  return Decoration.set(decorations);
}

interface EmbedPreviewState {
  readonly generation: number;
  readonly decorations: DecorationSet;
}

/** Einbettungen in der Live Preview; Blöcke über Zeilen brauchen ein `StateField`. */
export function embedPreview(context: EmbedPreviewContext): Extension {
  return StateField.define<EmbedPreviewState>({
    create: (state) => ({ generation: 0, decorations: buildEmbedPreviews(state, context) }),
    update(value, tr) {
      const refresh = tr.effects.some((effect) => effect.is(refreshEmbeds));
      if (
        refresh ||
        tr.docChanged ||
        tr.selection ||
        syntaxTree(tr.startState) !== syntaxTree(tr.state)
      ) {
        const generation = value.generation + (refresh ? 1 : 0);
        return { generation, decorations: buildEmbedPreviews(tr.state, context, generation) };
      }
      return value;
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
  });
}

/** Ob Einbettungen neu rendern sollen; auch die in Tabellen hören darauf. */
export function refreshesEmbeds(update: ViewUpdate): boolean {
  return update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refreshEmbeds)));
}

/** Rendert die Einbettungen eines Editors neu; ohne `embedPreview` geschieht nichts. */
export function refreshEmbedPreviews(view: EditorView): void {
  view.dispatch({ effects: refreshEmbeds.of(null) });
}
