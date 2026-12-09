import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { MycelNode } from '../syntax/mycel-syntax';

/** Bereich im Dokument, für den Dekorationen berechnet werden (üblicherweise der sichtbare). */
export interface DocRange {
  readonly from: number;
  readonly to: number;
}

const HEADING = /^ATXHeading([1-6])$/;
const SPACE = 32;

/** Inline-Knoten, deren Markierungszeichen außerhalb der Auswahl verschwinden. */
const INLINE_MARKS: Readonly<Record<string, string>> = {
  Emphasis: 'EmphasisMark',
  StrongEmphasis: 'EmphasisMark',
  Strikethrough: 'StrikethroughMark',
  InlineCode: 'CodeMark',
  [MycelNode.Highlight]: MycelNode.HighlightMark,
};

const hidden = Decoration.replace({});

const headingLines = Array.from({ length: 6 }, (_, index) =>
  Decoration.line({ class: `HyperMD-header HyperMD-header-${index + 1}` }),
);
const codeBlockLine = Decoration.line({ class: 'HyperMD-codeblock' });
const quoteLine = Decoration.line({ class: 'HyperMD-quote' });
const frontmatterLine = Decoration.line({ class: 'HyperMD-frontmatter' });

/** Checkbox einer Aufgabe; Klassen wie in der Leseansicht, damit Themes beide treffen. */
class TaskCheckbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  override eq(other: TaskCheckbox): boolean {
    return other.checked === this.checked;
  }

  toDOM(view: EditorView): HTMLElement {
    const input = view.dom.ownerDocument.createElement('input');
    input.type = 'checkbox';
    input.className = 'task-list-item-checkbox';
    input.checked = this.checked;
    input.setAttribute('aria-label', this.checked ? 'Aufgabe erledigt' : 'Aufgabe offen');
    return input;
  }

  /** Klicks erreichen den `mousedown`-Handler des Plugins, der den Text umschaltet. */
  override ignoreEvent(): boolean {
    return false;
  }
}

/** Punkt anstelle von `-`, `*` oder `+` einer Aufzählung; Klasse wie in Themes üblich. */
class ListBullet extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(view: EditorView): HTMLElement {
    const bullet = view.dom.ownerDocument.createElement('span');
    bullet.className = 'list-bullet';
    bullet.setAttribute('aria-hidden', 'true');
    return bullet;
  }
}

const listBullet = Decoration.replace({ widget: new ListBullet() });

function touchesSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

function hide(decorations: Range<Decoration>[], from: number, to: number): void {
  if (to > from) decorations.push(hidden.range(from, to));
}

function addLines(
  state: EditorState,
  decorations: Range<Decoration>[],
  node: SyntaxNode,
  line: Decoration,
): void {
  const last = state.doc.lineAt(node.to).number;
  for (let number = state.doc.lineAt(node.from).number; number <= last; number++) {
    decorations.push(line.range(state.doc.line(number).from));
  }
}

function decorateHeading(
  state: EditorState,
  decorations: Range<Decoration>[],
  node: SyntaxNode,
  level: number,
): void {
  const line = state.doc.lineAt(node.from);
  decorations.push(headingLines[level - 1]!.range(line.from));
  if (touchesSelection(state, line.from, line.to)) return;
  const mark = node.getChild('HeaderMark');
  if (!mark || mark.from !== node.from) return;
  // Das Leerzeichen nach `#` gehört optisch zum Zeichen und verschwindet mit.
  const end =
    state.doc.sliceString(mark.to, mark.to + 1).charCodeAt(0) === SPACE ? mark.to + 1 : mark.to;
  hide(decorations, mark.from, end);
}

function decorateLink(decorations: Range<Decoration>[], node: SyntaxNode): void {
  const [open, close] = node.getChildren('LinkMark');
  // Nur mit Ziel: `[text]` allein ist meist kein Link, sondern etwa der Kopf eines Callouts
  // (`> [!tip]`); die Leseansicht zeigt solche Klammern auch.
  if (!open || !close || !node.getChild('URL')) return;
  // `[Text](Ziel)`: sichtbar bleibt nur der Text; das Ziel steht beim Bearbeiten wieder da.
  hide(decorations, open.from, open.to);
  hide(decorations, close.from, node.to);
}

function decorateWikiLink(decorations: Range<Decoration>[], node: SyntaxNode): void {
  const marks = node.getChildren(MycelNode.WikiLinkMark);
  const target = node.getChild(MycelNode.WikiLinkTarget);
  const alias = node.getChild(MycelNode.WikiLinkAlias);
  for (const mark of marks) hide(decorations, mark.from, mark.to);
  // Mit Alias zeigt der Link nur den Alias, sonst das Ziel.
  if (target && alias) hide(decorations, target.from, alias.from);
}

function decorateTask(
  state: EditorState,
  decorations: Range<Decoration>[],
  node: SyntaxNode,
): void {
  if (touchesSelection(state, node.from, node.to)) return;
  const checked = /^\[[xX]\]$/.test(state.doc.sliceString(node.from, node.to));
  decorations.push(
    Decoration.replace({ widget: new TaskCheckbox(checked) }).range(node.from, node.to),
  );
}

/**
 * Listenzeichen: Vor einer Aufgabe verschwindet `- ` ganz, die Checkbox ersetzt es; in einer
 * Aufzählung steht ein Punkt statt des Zeichens. Berührt die Auswahl das Zeichen (bei Aufgaben
 * auch die Checkbox), bleibt der Text stehen, damit man ihn bearbeiten kann.
 */
function decorateListMark(
  state: EditorState,
  decorations: Range<Decoration>[],
  mark: SyntaxNode,
): void {
  const item = mark.parent;
  if (item?.name !== 'ListItem') return;
  const taskMarker = item.getChild('Task')?.getChild('TaskMarker');
  const sameLine = taskMarker && state.doc.lineAt(taskMarker.from).from <= mark.from;
  if (taskMarker && sameLine) {
    if (!touchesSelection(state, mark.from, taskMarker.to)) {
      hide(decorations, mark.from, taskMarker.from);
    }
    return;
  }
  if (item.parent?.name !== 'BulletList') return;
  if (touchesSelection(state, mark.from, mark.to)) return;
  decorations.push(listBullet.range(mark.from, mark.to));
}

/**
 * Berechnet die Dekorationen der Live Preview (Bauplan 5, P1): Zeilenklassen für Überschriften,
 * Codeblöcke, Zitate und Frontmatter, dazu ausgeblendete Markierungszeichen, Punkte für
 * Aufzählungen und Checkboxen für Aufgaben. Wo die Auswahl ein Element berührt, bleibt sein Markdown sichtbar und bearbeitbar.
 *
 * Reine Funktion des Editorzustands, damit sie ohne DOM testbar ist.
 */
export function buildLivePreview(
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
        const node = ref.node;
        const name = node.name;
        const heading = HEADING.exec(name);
        if (heading) {
          decorateHeading(state, decorations, node, Number(heading[1]));
          return;
        }
        switch (name) {
          case 'FencedCode':
            addLines(state, decorations, node, codeBlockLine);
            return false;
          case 'Blockquote':
            addLines(state, decorations, node, quoteLine);
            return;
          case MycelNode.Frontmatter:
            addLines(state, decorations, node, frontmatterLine);
            return false;
          case 'TaskMarker':
            decorateTask(state, decorations, node);
            return;
          case 'ListMark':
            decorateListMark(state, decorations, node);
            return;
        }
        if (touchesSelection(state, node.from, node.to)) return;
        const mark = INLINE_MARKS[name];
        if (mark) {
          for (const child of node.getChildren(mark)) hide(decorations, child.from, child.to);
        } else if (name === 'Link') {
          decorateLink(decorations, node);
        } else if (name === MycelNode.WikiLink) {
          decorateWikiLink(decorations, node);
        }
        return;
      },
    });
  }
  return Decoration.set(decorations, true);
}

/** Schaltet `[ ]` und `[x]` um, wenn eine Checkbox der Live Preview angeklickt wird. */
function toggleTask(view: EditorView, target: HTMLElement): boolean {
  const pos = view.posAtDOM(target);
  const marker = view.state.doc.sliceString(pos, pos + 3);
  if (!/^\[[ xX]\]$/.test(marker)) return false;
  view.dispatch({
    changes: { from: pos + 1, to: pos + 2, insert: marker[1] === ' ' ? 'x' : ' ' },
    userEvent: 'input.toggle-task',
  });
  return true;
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildLivePreview(view.state, view.visibleRanges);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildLivePreview(update.state, update.view.visibleRanges);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      mousedown(event, view) {
        const target = event.target as HTMLElement | null;
        if (!target?.classList?.contains('task-list-item-checkbox')) return false;
        event.preventDefault();
        return toggleTask(view, target);
      },
    },
  },
);

/**
 * Live Preview: Markdown bleibt der Text im Editor, wirkt aber formatiert. Die Klasse
 * `is-live-preview` setzt die View auf ihren Rahmen `.markdown-source-view`.
 */
export function livePreview(): Extension {
  return livePreviewPlugin;
}
