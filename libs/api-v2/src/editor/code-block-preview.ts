import { syntaxTree } from '@codemirror/language';
import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { t } from '@mycel/i18n';
import { RenderedBlockWidget, touchesSelection, type RenderedBlockContext } from './rendered-block';

/** Was die Darstellung von Codeblöcken im Editor von der View braucht. */
export type CodeBlockPreviewContext = RenderedBlockContext;

/** Lässt alle Codeblöcke neu rendern, etwa wenn ein Plugin eine Sprache an- oder abmeldet. */
const refreshCodeBlocks = StateEffect.define<null>();

/**
 * Ein Codeblock, den ein Plugin rendert. Klicks bleiben beim Block, denn darin stehen Links,
 * Checkboxen und Knöpfe; zum Quelltext führt der Knopf an seiner Ecke. Themes kennen beide Klassen.
 */
class CodeBlockWidget extends RenderedBlockWidget {
  constructor(
    source: string,
    sourcePath: string,
    private readonly block: CodeBlockPreviewContext,
    generation: number,
  ) {
    super(source, sourcePath, block, 'cm-preview-code-block', generation);
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrapper = super.toDOM(view);
    const document = wrapper.ownerDocument;
    const button = document.createElement('div');
    button.className = 'edit-block-button';
    button.setAttribute('role', 'button');
    button.setAttribute('aria-label', t('editor.editBlock'));
    const icon = this.block.renderer.icons?.createElement(document, 'code-xml');
    if (icon) button.append(icon);
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      const { doc } = view.state;
      const first = doc.lineAt(view.posAtDOM(wrapper));
      // Hinter den Zaun, an den Anfang des Inhalts.
      const anchor = first.number < doc.lines ? doc.line(first.number + 1).from : first.to;
      view.dispatch({ selection: { anchor } });
      view.focus();
    });
    wrapper.append(button);
    return wrapper;
  }
}

/** Die Sprache eines abgeschlossenen Codeblocks; `null` ohne Angabe oder ohne letzten Zaun. */
function languageOf(state: EditorState, node: SyntaxNode): string | null {
  const info = node.getChild('CodeInfo');
  if (!info || node.getChildren('CodeMark').length < 2) return null;
  return state.sliceDoc(info.from, info.to).trim().split(/\s+/)[0] || null;
}

/**
 * Ersetzt oberste Codeblöcke, für deren Sprache sich ein Handler angemeldet hat, durch seine
 * Ausgabe, solange die Auswahl sie nicht berührt, etwa Abfragen von Dataview und Tasks. In Listen
 * und Zitaten bleibt der Quelltext: Ein Ersatz über ganze Zeilen würde Zeichen davor verschlucken.
 */
export function buildCodeBlockPreviews(
  state: EditorState,
  context: CodeBlockPreviewContext,
  generation = 0,
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const sourcePath = context.sourcePath();
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== 'FencedCode') continue;
    const language = languageOf(state, node);
    if (!language || !context.renderer.postProcessors.hasCodeBlock(language)) continue;
    const from = state.doc.lineAt(node.from).from;
    const to = state.doc.lineAt(node.to).to;
    if (touchesSelection(state, from, to)) continue;
    const widget = new CodeBlockWidget(state.sliceDoc(from, to), sourcePath, context, generation);
    decorations.push(Decoration.replace({ widget, block: true }).range(from, to));
  }
  return Decoration.set(decorations);
}

interface CodeBlockPreviewState {
  readonly generation: number;
  readonly decorations: DecorationSet;
}

/**
 * Codeblöcke von Plugins in der Live Preview; Blöcke über Zeilen brauchen ein `StateField`. Meldet
 * ein Plugin eine Sprache an oder ab, zeichnen sie sich neu.
 */
export function codeBlockPreview(context: CodeBlockPreviewContext): Extension {
  return [
    StateField.define<CodeBlockPreviewState>({
      create: (state) => ({ generation: 0, decorations: buildCodeBlockPreviews(state, context) }),
      update(value, tr) {
        const refresh = tr.effects.some((effect) => effect.is(refreshCodeBlocks));
        if (
          refresh ||
          tr.docChanged ||
          tr.selection ||
          syntaxTree(tr.startState) !== syntaxTree(tr.state)
        ) {
          const generation = value.generation + (refresh ? 1 : 0);
          return { generation, decorations: buildCodeBlockPreviews(tr.state, context, generation) };
        }
        return value;
      },
      provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
    }),
    ViewPlugin.define((view) => {
      const subscription = context.renderer.postProcessors.onCodeBlocksChange(() =>
        view.dispatch({ effects: refreshCodeBlocks.of(null) }),
      );
      return { destroy: () => subscription.dispose() };
    }),
  ];
}
