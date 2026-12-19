import { syntaxTree } from '@codemirror/language';
import { Compartment, type EditorState, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { MycelNode } from '../syntax/mycel-syntax';
import type { DocRange } from './live-preview';

/**
 * Knoten, die keine Prosa sind und deshalb nie als Rechtschreibfehler auffallen sollen
 * (Bauplan 9.1, Rechtschreibprüfung). Chromium prüft den Text eines `contenteditable` und
 * überspringt nur, was `spellcheck="false"` trägt.
 *
 * Nicht dabei sind bewusst: `%%Kommentare%%` (die eigenen Notizen des Autors, meist Prosa) und
 * der Anzeigetext hinter `|` in Wiki-Links, `[Text](Ziel)` und Bild-Alternativtexte.
 */
const NOT_PROSE = new Set<string>([
  'InlineCode',
  'FencedCode',
  'CodeBlock',
  'HTMLTag',
  'URL',
  MycelNode.Frontmatter,
  MycelNode.InlineMath,
  MycelNode.BlockMath,
  MycelNode.Hashtag,
  MycelNode.FootnoteReference,
  MycelNode.FootnoteLabel,
]);

const skip = Decoration.mark({ attributes: { spellcheck: 'false' } });

function exclude(decorations: Range<Decoration>[], from: number, to: number): void {
  if (to > from) decorations.push(skip.range(from, to));
}

/**
 * Wiki-Links und Einbettungen: Ziel, Unterpfad und Klammern gehören nicht zur Prosa, nur ein
 * Anzeigetext hinter `|` darf geprüft werden. Ohne Anzeigetext ist alles Ziel.
 */
function excludeWikiLink(decorations: Range<Decoration>[], node: SyntaxNode): void {
  const alias = node.getChild(MycelNode.WikiLinkAlias);
  if (!alias) {
    exclude(decorations, node.from, node.to);
    return;
  }
  exclude(decorations, node.from, alias.from);
  exclude(decorations, alias.to, node.to);
}

/**
 * Bereiche, die Chromium nicht prüfen soll, als Dekorationen mit `spellcheck="false"`. Reine
 * Funktion des Editorzustands, damit sie wie `buildLivePreview` ohne DOM testbar ist.
 */
export function buildSpellcheckExclusions(
  state: EditorState,
  ranges: readonly DocRange[] = [{ from: 0, to: state.doc.length }],
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  for (const { from, to } of ranges) {
    tree.iterate({
      from,
      to,
      enter: (ref) => {
        const name = ref.name;
        if (NOT_PROSE.has(name)) {
          exclude(decorations, ref.from, ref.to);
          return false;
        }
        if (name === MycelNode.WikiLink || name === MycelNode.Embed) {
          excludeWikiLink(decorations, ref.node);
          return false;
        }
        return;
      },
    });
  }
  return Decoration.set(decorations, true);
}

/**
 * Alle lebenden Editoren mit dieser Erweiterung. Der Schalter der App ({@link
 * setSpellcheckEverywhere}) erreicht so jeden Editor, auch in Popouts, Canvas-Karten und im
 * kleinen Editor, ohne dass jeder selbst fragen muss (Bauplan 9.1, Schritt 4).
 */
const liveViews = new Set<EditorView>();

/** Anfangszustand neuer Editoren: der zuletzt gesetzte Schalter der App. */
let preferred = true;

const exclusionsPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(private readonly view: EditorView) {
      this.decorations = buildSpellcheckExclusions(view.state, view.visibleRanges);
      liveViews.add(view);
    }

    destroy(): void {
      liveViews.delete(this.view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildSpellcheckExclusions(update.state, update.view.visibleRanges);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/**
 * CodeMirror setzt `spellcheck="false"` an `.cm-content`; ohne dieses Attribut prüft Chromium
 * im Editor nichts. `autocorrect="off"` bleibt, das ist Sache von CodeMirror.
 */
const attributesOn = EditorView.contentAttributes.of({ spellcheck: 'true' });

/** Eine Gruppe für alle Editoren: Der Zustand liegt je `EditorState`, nicht in der Gruppe. */
const switchable = new Compartment();

/**
 * Rechtschreibprüfung im Editor: Chromium prüft den Text (Wörterbuch, Wellenlinie, Menü), diese
 * Erweiterung sagt ihm nur, wo Prosa steht. Zur Laufzeit lässt sie sich mit
 * {@link setSpellcheck} umlegen; `enabled` gibt den Anfangszustand an, Standard ist der Stand von
 * {@link setSpellcheckEverywhere} (zu Beginn: an).
 */
export function spellcheck(enabled = preferred): Extension {
  return [switchable.of(enabled ? attributesOn : []), exclusionsPlugin];
}

/** Schaltet die Prüfung eines Editors an oder aus, ohne ihn neu aufzubauen. */
export function setSpellcheck(view: EditorView, enabled: boolean): void {
  if (isSpellcheckEnabled(view.state) === enabled) return;
  view.dispatch({ effects: switchable.reconfigure(enabled ? attributesOn : []) });
}

/** Ob die Prüfung im Zustand eingeschaltet ist; ohne die Erweiterung `false`. */
export function isSpellcheckEnabled(state: EditorState): boolean {
  return switchable.get(state) === attributesOn;
}

/**
 * Schaltet die Prüfung in allen offenen Editoren um und merkt sich den Wert für neue. Die App
 * ruft es mit dem Zustand aus dem Main-Prozess.
 */
export function setSpellcheckEverywhere(enabled: boolean): void {
  preferred = enabled;
  for (const view of liveViews) setSpellcheck(view, enabled);
}
