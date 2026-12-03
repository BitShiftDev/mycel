import {
  Facet,
  StateField,
  type EditorState,
  type Extension,
  type Text,
  type Transaction,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { parseYaml } from '@mycel/markdown';
import type { PropertiesDisplay } from './properties';
import type { FrontmatterData } from './properties-editor';

/** Der Frontmatter-Block am Anfang eines Editors. */
export interface FrontmatterBlock {
  /** Ende der schließenden Zaunzeile (ohne Zeilenumbruch). */
  readonly to: number;
  /** Die Frontmatter als Objekt; `null`, wenn das YAML keine Zuordnung ist. */
  readonly data: FrontmatterData | null;
}

const OPENING_FENCE = /^---[ \t]*$/;
const CLOSING_FENCE = /^(?:---|\.\.\.)[ \t]*$/;

function isPlainObject(value: unknown): value is FrontmatterData {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Sucht einen geschlossenen Frontmatter-Block zeilenweise, ohne den ganzen Text zu einem String
 * zu machen; dieselben Regeln wie `getFrontMatterInfo` aus `@mycel/markdown`.
 */
export function findFrontmatterBlock(doc: Text): FrontmatterBlock | null {
  if (!OPENING_FENCE.test(doc.line(1).text)) return null;
  for (let number = 2; number <= doc.lines; number++) {
    const line = doc.line(number);
    if (!CLOSING_FENCE.test(line.text)) continue;
    const yaml = number === 2 ? '' : doc.sliceString(doc.line(2).from, line.from - 1);
    let data: FrontmatterData | null = null;
    try {
      const parsed = parseYaml(yaml);
      if (parsed === null || parsed === undefined) data = {};
      else if (isPlainObject(parsed)) data = parsed;
    } catch {
      data = null;
    }
    return { to: line.to, data };
  }
  return null;
}

/** Darstellung der Eigenschaften in diesem Editor; Standard `visible`. */
export const propertiesDisplay = Facet.define<PropertiesDisplay, PropertiesDisplay>({
  combine: (values) => values[0] ?? 'visible',
});

interface FieldValue {
  readonly block: FrontmatterBlock | null;
  readonly decorations: DecorationSet;
}

/** Hält das Element des Eigenschaften-Editors; dasselbe Element über alle Neuzeichnungen. */
class PropertiesWidget extends WidgetType {
  constructor(readonly el: HTMLElement) {
    super();
  }

  override eq(other: PropertiesWidget): boolean {
    return other.el === this.el;
  }

  toDOM(): HTMLElement {
    return this.el;
  }

  override updateDOM(): boolean {
    return true;
  }

  /** Tastendrücke und Klicks in den Feldern gehören dem Editor der Eigenschaften. */
  override ignoreEvent(): boolean {
    return true;
  }

  /** Das Element lebt mit der View weiter; CodeMirror nimmt es nur heraus. */
  override destroy(): void {}
}

/**
 * Live Preview der Frontmatter (Bauplan 5, P4: Properties): Ein gültiger Block wird durch den
 * Eigenschaften-Editor ersetzt (`visible`) oder ganz ausgeblendet (`hidden`); mit `source` und
 * bei ungültigem YAML bleibt der Text sichtbar, damit sich der Fehler beheben lässt.
 *
 * Der Block ist ein Ersatz über ganze Zeilen: Der Cursor springt darüber, Pfeiltasten landen
 * davor oder danach. Bearbeitet wird nur über den Editor im Widget.
 */
export function frontmatterProperties(el: HTMLElement): {
  readonly extension: Extension;
  readonly field: StateField<FieldValue>;
} {
  const widget = new PropertiesWidget(el);
  const compute = (state: EditorState): FieldValue => {
    const block = findFrontmatterBlock(state.doc);
    const display = state.facet(propertiesDisplay);
    if (!block || block.data === null || display === 'source') {
      return { block, decorations: Decoration.none };
    }
    const decoration =
      display === 'visible'
        ? Decoration.replace({ widget, block: true })
        : Decoration.replace({ block: true });
    return { block, decorations: Decoration.set([decoration.range(0, block.to)]) };
  };
  const touchesBlock = (transaction: Transaction, previous: FieldValue): boolean => {
    const end = previous.block?.to ?? transaction.startState.doc.line(1).to;
    return transaction.changes.touchesRange(0, end + 1) !== false;
  };
  const field = StateField.define<FieldValue>({
    create: compute,
    update(value, transaction) {
      if (
        transaction.reconfigured ||
        (transaction.docChanged && touchesBlock(transaction, value))
      ) {
        return compute(transaction.state);
      }
      if (!transaction.docChanged) return value;
      return { block: value.block, decorations: value.decorations.map(transaction.changes) };
    },
    provide: (f) => EditorView.decorations.from(f, (value) => value.decorations),
  });
  return { extension: field, field };
}
