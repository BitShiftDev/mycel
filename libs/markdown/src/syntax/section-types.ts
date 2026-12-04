import { MycelNode } from './mycel-syntax';

/**
 * Typ eines obersten Blocks, wie ihn `SectionCache` in `obsidian.d.ts` nennt. Index und
 * Leseansicht teilen die Zuordnung, damit Abschnitte überall gleich heißen (Bauplan 7, „Ein
 * Parser, zwei Ausgaben“).
 */
export type SectionType =
  | 'blockquote'
  | 'callout'
  | 'code'
  | 'element'
  | 'footnoteDefinition'
  | 'heading'
  | 'html'
  | 'list'
  | 'math'
  | 'paragraph'
  | 'table'
  | 'text'
  | 'thematicBreak'
  | 'yaml';

const SECTION_TYPES: Readonly<Record<string, SectionType>> = {
  [MycelNode.Frontmatter]: 'yaml',
  ATXHeading1: 'heading',
  ATXHeading2: 'heading',
  ATXHeading3: 'heading',
  ATXHeading4: 'heading',
  ATXHeading5: 'heading',
  ATXHeading6: 'heading',
  SetextHeading1: 'heading',
  SetextHeading2: 'heading',
  Paragraph: 'paragraph',
  BulletList: 'list',
  OrderedList: 'list',
  Blockquote: 'blockquote',
  FencedCode: 'code',
  CodeBlock: 'code',
  HorizontalRule: 'thematicBreak',
  Table: 'table',
  [MycelNode.BlockMath]: 'math',
  HTMLBlock: 'html',
  CommentBlock: 'html',
  ProcessingInstructionBlock: 'html',
  LinkReference: 'text',
};

/** Erste Zeile eines Callouts: `> [!note]`, `> [!tip]- Titel`. */
export const CALLOUT_START = /^\s*>\s?\[![^\]\s]+\]/;
/** Zeile, die eine Fußnote definiert: `[^1]: Text`. */
export const FOOTNOTE_DEFINITION = /^\[\^([^\]\s]+)\]:/;

/**
 * Abschnittstyp eines obersten Knotens; `text` ist sein Quelltext ohne abschließenden Leerraum.
 * Callouts und Fußnotendefinitionen erkennt die Grammatik nicht als eigene Knoten, sondern
 * dieser Text.
 */
export function sectionTypeOf(nodeName: string, text: string): SectionType {
  const type = SECTION_TYPES[nodeName] ?? 'element';
  if (type === 'blockquote' && CALLOUT_START.test(text)) return 'callout';
  if ((type === 'paragraph' || type === 'text') && FOOTNOTE_DEFINITION.test(text)) {
    return 'footnoteDefinition';
  }
  return type;
}
