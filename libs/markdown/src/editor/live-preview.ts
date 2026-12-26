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
import { t } from '@mycel/i18n';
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
const ruleLine = Decoration.line({ class: 'HyperMD-hr' });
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
    input.setAttribute('aria-label', this.checked ? t('editor.taskDone') : t('editor.taskOpen'));
    return input;
  }

  /** Klicks erreichen die Handler des Plugins, die den Text umschalten. */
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
/** Sichtbares Listenzeichen (Zahl, oder `-` beim Bearbeiten), so breit wie der Punkt. */
const rawListMarker = Decoration.mark({ class: 'list-marker-raw' });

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

/** Zeilen eines Zitats; in einem Zitat im Zitat zählt die Tiefe, weil die `>` verschwinden. */
function decorateQuote(
  state: EditorState,
  decorations: Range<Decoration>[],
  quote: SyntaxNode,
): void {
  let depth = 1;
  for (let node = quote.parent; node; node = node.parent) {
    if (node.name === 'Blockquote') depth++;
  }
  // Die Zeilenklasse des äußeren Zitats steht schon da; hier kommt nur die Tiefe dazu.
  const line =
    depth === 1
      ? quoteLine
      : Decoration.line({
          class: 'HyperMD-quote-nested',
          attributes: { style: `--mycel-quote-depth:${depth}` },
        });
  addLines(state, decorations, quote, line);
}

/** `>` samt Leerzeichen verschwindet, außer in den Zeilen, die die Auswahl berührt. */
function decorateQuoteMark(
  state: EditorState,
  decorations: Range<Decoration>[],
  mark: SyntaxNode,
): void {
  const line = state.doc.lineAt(mark.from);
  if (touchesSelection(state, line.from, line.to)) return;
  hide(decorations, mark.from, markerEnd(state, mark));
}

/**
 * `---` wird zur Linie über die ganze Zeile. Hinter einem Listenzeichen bleibt der Text stehen, die
 * Linie liefe sonst durch das Zeichen.
 */
function decorateRule(
  state: EditorState,
  decorations: Range<Decoration>[],
  rule: SyntaxNode,
): void {
  const line = state.doc.lineAt(rule.from);
  if (touchesSelection(state, line.from, line.to)) return;
  if (!/^[\s>]*$/.test(state.doc.sliceString(line.from, rule.from))) return;
  decorations.push(ruleLine.range(line.from));
  hide(decorations, rule.from, rule.to);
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

/** Ende eines Listen- oder Zitatzeichens samt dem einen Leerzeichen dahinter. */
function markerEnd(state: EditorState, mark: SyntaxNode): number {
  return state.doc.sliceString(mark.to, mark.to + 1) === ' ' ? mark.to + 1 : mark.to;
}

/** Nur Leerraum zwischen `from` und `to`? (Nicht der Fall in Zitaten: `> - Punkt`.) */
function isBlank(state: EditorState, from: number, to: number): boolean {
  return /^[ \t]*$/.test(state.doc.sliceString(from, to));
}

function listDepth(item: SyntaxNode): number {
  let depth = 0;
  for (let node = item.parent; node; node = node.parent) {
    if (node.name === 'BulletList' || node.name === 'OrderedList') depth++;
  }
  return depth;
}

/**
 * Hängender Einzug der Listen: Der Quelltext rückt mit Leerzeichen oder Tabs ein, deren Breite in
 * einer Proportionalschrift klein und vom Zeichen abhängig ist (ein Tab war kaum eine Zeichenbreite
 * tief), und umbrochene Zeilen begannen am linken Rand statt unter dem Text. Deshalb verschwindet
 * der führende Leerraum, und eine Zeilenklasse setzt den Einzug aus der Verschachtelungstiefe
 * (`--list-indent` je Ebene); die erste Zeile zieht um die Breite des Zeichens zurück, so beginnen
 * alle Zeilen eines Eintrags bei demselben Text. Folgezeilen desselben Absatzes bekommen den Einzug
 * ohne Rückzug. Einträge in Zitaten bleiben unberührt, dort bestimmt der Zitatrand die Zeile.
 */
function decorateListItem(
  state: EditorState,
  decorations: Range<Decoration>[],
  item: SyntaxNode,
): void {
  const mark = item.getChild('ListMark');
  if (!mark) return;
  const first = state.doc.lineAt(mark.from);
  if (!isBlank(state, first.from, mark.from)) return;
  const depth = listDepth(item);
  const task = item.getChild('Task')?.getChild('TaskMarker');
  // Breite des Zeichens in Zeichenbreiten: Punkt und Checkbox nehmen `--mycel-list-marker`,
  // längere nummerierte Zeichen (`10.`) mehr.
  const columns =
    task && state.doc.lineAt(task.from).number === first.number
      ? 2
      : markerEnd(state, mark) - mark.from;
  const style = `--mycel-list-depth:${depth};--mycel-list-ch:${Math.max(columns, 2)}`;
  const classes = `HyperMD-list-line HyperMD-list-line-${depth}`;
  decorations.push(
    Decoration.line({ class: `${classes} HyperMD-list-line-first`, attributes: { style } }).range(
      first.from,
    ),
  );
  hide(decorations, first.from, mark.from);

  const body = item.getChild('Task') ?? item.getChild('Paragraph');
  if (!body) return;
  const last = state.doc.lineAt(body.to).number;
  for (let number = first.number + 1; number <= last; number++) {
    const line = state.doc.line(number);
    const text = line.text;
    const indent = text.length - text.trimStart().length;
    // Nur echte Folgezeilen des Absatzes; Zitatzeichen oder Zeichen davor bleiben, wie sie sind.
    if (!isBlank(state, line.from, line.from + indent)) continue;
    decorations.push(Decoration.line({ class: classes, attributes: { style } }).range(line.from));
    hide(decorations, line.from, line.from + indent);
  }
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
      // Den Abstand zum Text gibt die Breite der Checkbox vor (`--mycel-list-marker`), damit der
      // Text der ersten Zeile genau dort beginnt, wo die Folgezeilen einrücken.
      if (state.doc.sliceString(taskMarker.to, taskMarker.to + 1) === ' ') {
        hide(decorations, taskMarker.to, taskMarker.to + 1);
      }
    }
    return;
  }
  const end = markerEnd(state, mark);
  if (item.parent?.name !== 'BulletList') {
    // Nummern bleiben sichtbar, brauchen aber mindestens die Breite des Punkts.
    decorations.push(rawListMarker.range(mark.from, end));
    return;
  }
  if (touchesSelection(state, mark.from, mark.to)) {
    // Beim Bearbeiten steht `-` da; die Breite bleibt, damit der Text nicht springt.
    decorations.push(rawListMarker.range(mark.from, end));
    return;
  }
  // Das Leerzeichen gehört zum Punkt: seine Breite (`--mycel-list-marker`) ersetzt beide.
  decorations.push(listBullet.range(mark.from, end));
}

/**
 * Berechnet die Dekorationen der Live Preview (Bauplan 5, P1): Zeilenklassen für Überschriften,
 * Codeblöcke, Zitate, Trennlinien und Frontmatter, dazu ausgeblendete Markierungszeichen, Punkte
 * für Aufzählungen und Checkboxen für Aufgaben. Wo die Auswahl ein Element berührt, bleibt sein
 * Markdown sichtbar und bearbeitbar.
 *
 * Reine Funktion des Editorzustands, damit sie ohne DOM testbar ist.
 */
export function buildLivePreview(
  state: EditorState,
  ranges: readonly DocRange[] = [{ from: 0, to: state.doc.length }],
): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  // Sichtbare Bereiche können denselben Eintrag treffen; seine Zeilen bekommen nur einmal Klassen.
  const items = new Set<number>();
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
            // Der Code selbst bleibt, wie er ist, nur die Zeichen eines Zitats darum nicht.
            for (const mark of node.getChildren('QuoteMark')) {
              decorateQuoteMark(state, decorations, mark);
            }
            return false;
          case 'Blockquote':
            decorateQuote(state, decorations, node);
            return;
          case 'QuoteMark':
            decorateQuoteMark(state, decorations, node);
            return;
          case 'HorizontalRule':
            decorateRule(state, decorations, node);
            return;
          case MycelNode.Frontmatter:
            addLines(state, decorations, node, frontmatterLine);
            return false;
          case 'TaskMarker':
            decorateTask(state, decorations, node);
            return;
          case 'ListItem':
            if (!items.has(node.from)) {
              items.add(node.from);
              decorateListItem(state, decorations, node);
            }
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

/**
 * Schaltet nach einem Klick um, wenn ihn niemand für sich beansprucht. Plugins hören am Rahmen des
 * Editors zu und rufen `preventDefault()`, wenn sie die Aufgabe selbst ändern (Tasks trägt dabei
 * das Datum ein und legt die Wiederholung an). Deshalb fällt die Entscheidung erst am Fenster,
 * nach allen Handlern des Dokuments.
 */
function toggleUnlessHandled(view: EditorView, target: HTMLElement, click: Event): void {
  const win = view.dom.ownerDocument.defaultView;
  if (!win) return;
  const decide = (event: Event): void => {
    if (event !== click || event.defaultPrevented) return;
    // Den Haken zeichnet die Live Preview nach dem Text neu.
    event.preventDefault();
    toggleTask(view, target);
  };
  win.addEventListener('click', decide, { once: true });
  // Hält ein Plugin das Ereignis an, kommt es nie am Fenster an.
  win.setTimeout(() => win.removeEventListener('click', decide), 0);
}

const isTaskCheckbox = (target: EventTarget | null): target is HTMLElement =>
  (target as HTMLElement | null)?.classList?.contains('task-list-item-checkbox') ?? false;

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
      mousedown(event) {
        if (!isTaskCheckbox(event.target)) return false;
        // Der Cursor bleibt, wo er ist; sonst stünde statt der Checkbox ihr Quelltext da.
        event.preventDefault();
        return true;
      },
      click(event, view) {
        if (isTaskCheckbox(event.target)) toggleUnlessHandled(view, event.target, event);
        return false;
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
