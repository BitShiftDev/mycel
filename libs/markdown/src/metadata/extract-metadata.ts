import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common';
import type {
  BlockCache,
  CachedMetadata,
  EmbedCache,
  FootnoteCache,
  FootnoteRefCache,
  FrontMatterCache,
  FrontmatterLinkCache,
  HeadingCache,
  LinkCache,
  ListItemCache,
  Pos,
  ReferenceLinkCache,
  SectionCache,
  TagCache,
} from '@mycel/core';
import { parseDocument } from 'yaml';
import { MycelNode, mycelParser } from '../syntax/mycel-syntax';
import { LineIndex } from './line-index';

/** Block-ID am Ende der letzten Zeile eines Blocks: `Text ^abc-1` (Bauplan 7, Markdown-Dialekt). */
const BLOCK_ID_AT_END = /(?:^|\s)\^([A-Za-z0-9-]+)\s*$/;
/** Absatz, der nur aus einer Block-ID besteht; sie gehört zum Block davor (Tabelle, Code …). */
const BLOCK_ID_ONLY = /^\^([A-Za-z0-9-]+)\s*$/;
/** Erste Zeile eines Callouts ohne `>`: `[!note]`, `[!tip]-`, `[!warning]+ Titel`. */
const CALLOUT_START = /^\s*>\s?\[![^\]\s]+\]/;
/** Zeile, die eine Fußnote definiert: `[^1]: Text`. */
const FOOTNOTE_DEFINITION = /^\[\^([^\]\s]+)\]:/;
/** Verweis auf eine Fußnote; nicht der Anfang einer Definition. */
const FOOTNOTE_REF = /\[\^([^\]\s]+)\](?!:)/g;
/** Schema wie `https:` oder `mailto:`: ein externer Link, kein Verweis in den Vault. */
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
/** Ganzer Frontmatter-Wert als Wiki-Link: `"[[Notiz]]"` oder `"[[Notiz|Text]]"`. */
const FRONTMATTER_LINK = /^\s*\[\[([^\]|]+)(?:\|([^\]]*))?\]\]\s*$/;

/** Bereiche, in denen nichts als Verweis, Tag oder Fußnote zählt. */
const OPAQUE_NODES = new Set([
  'InlineCode',
  'FencedCode',
  'CodeBlock',
  'Comment',
  'CommentBlock',
  'HTMLBlock',
  MycelNode.HiddenComment,
]);

const SECTION_TYPES: Readonly<Record<string, SectionCache['type']>> = {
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
  HTMLBlock: 'html',
  CommentBlock: 'html',
  ProcessingInstructionBlock: 'html',
  LinkReference: 'text',
};

/** Abschnitte, deren letzte Zeile eine Block-ID tragen kann; Listen tragen sie je Punkt. */
const SECTIONS_WITH_BLOCK_ID = new Set<SectionCache['type']>([
  'paragraph',
  'blockquote',
  'callout',
  'footnoteDefinition',
]);

/**
 * Liest die Metadaten einer Notiz aus dem Text: Links, Einbettungen, Tags, Überschriften,
 * Abschnitte, Listenpunkte, Block-IDs, Fußnoten und Frontmatter.
 *
 * Grundlage ist derselbe Lezer-Baum wie im Editor (Bauplan 7, „Ein Parser, zwei Ausgaben“), damit
 * Index und Live Preview nie unterschiedlich lesen. Reine Funktion ohne DOM, läuft im Worker.
 */
export function extractMetadata(text: string): CachedMetadata {
  return new MetadataExtractor(text).run();
}

class MetadataExtractor {
  private readonly lines: LineIndex;
  private readonly links: LinkCache[] = [];
  private readonly embeds: EmbedCache[] = [];
  private readonly tags: TagCache[] = [];
  private readonly headings: HeadingCache[] = [];
  private readonly sections: SectionCache[] = [];
  private readonly listItems: ListItemCache[] = [];
  private readonly footnotes: FootnoteCache[] = [];
  private readonly footnoteRefs: FootnoteRefCache[] = [];
  private readonly referenceLinks: ReferenceLinkCache[] = [];
  private readonly frontmatterLinks: FrontmatterLinkCache[] = [];
  private readonly blocks: Record<string, BlockCache> = {};
  private readonly opaque: { from: number; to: number }[] = [];
  private readonly referenceDefinitions = new Map<string, string>();
  private readonly referenceCandidates: { id: string; from: number; to: number }[] = [];
  private frontmatter: FrontMatterCache | undefined;
  private frontmatterPosition: Pos | undefined;

  constructor(private readonly text: string) {
    this.lines = new LineIndex(text);
  }

  run(): CachedMetadata {
    const tree = mycelParser.parse(this.text);
    tree.iterate({ enter: (ref) => this.visit(ref) });
    for (let child = tree.topNode.firstChild; child; child = child.nextSibling) {
      this.section(child);
    }
    this.collectFootnoteRefs();
    this.resolveReferenceLinks();
    return this.result();
  }

  /** Ein Knoten beim Durchlauf; `false` überspringt seine Kinder. */
  private visit(ref: SyntaxNodeRef): boolean | void {
    const name = ref.name;
    if (OPAQUE_NODES.has(name)) {
      this.opaque.push({ from: ref.from, to: ref.to });
      return false;
    }
    switch (name) {
      case MycelNode.Frontmatter:
        this.readFrontmatter(ref.node);
        this.opaque.push({ from: ref.from, to: ref.to });
        return false;
      case MycelNode.WikiLink:
      case MycelNode.Embed:
        this.wikiLink(ref.node, name === MycelNode.Embed);
        return false;
      case 'Link':
      case 'Image':
        this.markdownLink(ref.node, name === 'Image');
        return false;
      case 'LinkReference':
        this.referenceDefinition(ref.node);
        return false;
      case MycelNode.Hashtag:
        this.tags.push({ tag: this.slice(ref.from, ref.to), position: this.pos(ref.from, ref.to) });
        return false;
      case 'ListItem':
        this.listItem(ref.node);
        return;
      default:
        if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) {
          this.heading(ref.node);
        }
    }
  }

  private wikiLink(node: SyntaxNode, embed: boolean): void {
    const target = node.getChild(MycelNode.WikiLinkTarget);
    const alias = node.getChild(MycelNode.WikiLinkAlias);
    if (!target) return;
    const link = this.slice(target.from, target.to).trim();
    const reference = {
      link,
      original: this.slice(node.from, node.to),
      displayText: alias ? this.slice(alias.from, alias.to) : link,
      position: this.pos(node.from, node.to),
    };
    (embed ? this.embeds : this.links).push(reference);
  }

  /** `[Text](Ziel.md)` und `![Alt](Bild.png)`; externe Adressen zählen nicht als Verweis. */
  private markdownLink(node: SyntaxNode, embed: boolean): void {
    const url = node.getChild('URL');
    const marks = node.getChildren('LinkMark');
    if (!url) {
      if (!embed) this.referenceCandidate(node, marks);
      return;
    }
    let target = this.slice(url.from, url.to);
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    if (target === '' || URL_SCHEME.test(target)) return;

    const [open, close] = marks;
    const reference = {
      link: decodeLinkTarget(target),
      original: this.slice(node.from, node.to),
      displayText: open && close ? this.slice(open.to, close.from) : '',
      position: this.pos(node.from, node.to),
    };
    (embed ? this.embeds : this.links).push(reference);
  }

  /** `[id]` oder `[Text][id]` ohne Ziel; zählt erst, wenn es die Definition `[id]: …` gibt. */
  private referenceCandidate(node: SyntaxNode, marks: SyntaxNode[]): void {
    const label = node.getChild('LinkLabel');
    const [open, close] = marks;
    let id: string;
    if (label) id = this.slice(label.from + 1, label.to - 1);
    else if (open && close) id = this.slice(open.to, close.from);
    else return;
    if (id === '' || id.startsWith('^') || id.startsWith('!')) return;
    this.referenceCandidates.push({ id, from: node.from, to: node.to });
  }

  private referenceDefinition(node: SyntaxNode): void {
    const label = node.getChild('LinkLabel');
    const url = node.getChild('URL');
    if (!label || !url) return;
    const id = this.slice(label.from + 1, label.to - 1);
    if (id.startsWith('^')) return;
    const key = id.toLowerCase();
    if (!this.referenceDefinitions.has(key)) {
      this.referenceDefinitions.set(key, this.slice(url.from, url.to));
    }
  }

  private heading(node: SyntaxNode): void {
    const name = node.name;
    const atx = name.startsWith('ATXHeading');
    const level = Number(name.slice(-1));
    let heading: string;
    if (atx) {
      heading = this.slice(node.from, node.to)
        .replace(/^\s*#+/, '')
        .replace(/(?:^|\s)#+\s*$/, '');
    } else {
      const underline = node.getChild('HeaderMark');
      heading = this.slice(node.from, underline?.from ?? node.to).replace(/\s*\n\s*/g, ' ');
    }
    this.headings.push({
      heading: heading.trim(),
      level,
      position: this.pos(node.from, node.to),
    });
  }

  private listItem(node: SyntaxNode): void {
    const list = node.parent;
    const outer = list?.parent;
    const parent =
      outer?.name === 'ListItem'
        ? this.lines.lineAt(outer.from)
        : // `|| 0`, damit die erste Zeile nicht als -0 erscheint.
          -this.lines.lineAt(list?.firstChild?.from ?? node.from) || 0;

    // Ein Punkt endet vor seinen Unterpunkten; sie sind eigene Einträge.
    const nested = node.getChild('BulletList') ?? node.getChild('OrderedList');
    const end = this.trimEnd(node.from, nested?.from ?? node.to);
    const item: ListItemCache = { position: this.pos(node.from, end), parent };

    const marker = node.getChild('Task')?.getChild('TaskMarker');
    if (marker) item.task = this.text.charAt(marker.from + 1);
    const id = this.blockIdAtEnd(node.from, end);
    if (id) {
      item.id = id;
      this.blocks[id] = { id, position: item.position };
    }
    this.listItems.push(item);
  }

  /** Oberster Block als Abschnitt; dazu Block-IDs und Fußnotendefinitionen darin. */
  private section(node: SyntaxNode): void {
    let type = SECTION_TYPES[node.name] ?? 'element';
    const from = node.from;
    const to = this.trimEnd(from, node.to);
    const text = this.slice(from, to);

    let ownBlockId = SECTIONS_WITH_BLOCK_ID.has(type);
    if (type === 'paragraph' && BLOCK_ID_ONLY.test(text)) {
      const previous = this.sections.at(-1);
      const id = BLOCK_ID_ONLY.exec(text)?.[1];
      if (previous && previous.id === undefined && id) {
        previous.id = id;
        this.blocks[id] = { id, position: previous.position };
        ownBlockId = false;
      }
    }
    if (type === 'blockquote' && CALLOUT_START.test(text)) type = 'callout';
    if ((type === 'paragraph' || type === 'text') && FOOTNOTE_DEFINITION.test(text)) {
      type = 'footnoteDefinition';
    }
    if (type === 'paragraph' || type === 'text' || type === 'footnoteDefinition') {
      this.collectFootnotes(from, to);
    }

    const section: SectionCache = { type, position: this.pos(from, to) };
    if (ownBlockId && SECTIONS_WITH_BLOCK_ID.has(type)) {
      const id = this.blockIdAtEnd(from, to);
      if (id) {
        section.id = id;
        this.blocks[id] = { id, position: section.position };
      }
    }
    this.sections.push(section);
  }

  /** Jede Zeile `[^id]:` beginnt eine Fußnote, die bis zur nächsten oder zum Blockende reicht. */
  private collectFootnotes(from: number, to: number): void {
    const firstLine = this.lines.lineAt(from);
    const lastLine = this.lines.lineAt(to);
    const starts: { id: string; from: number }[] = [];
    for (let line = firstLine; line <= lastLine; line++) {
      const start = Math.max(from, this.lines.lineStart(line));
      const id = FOOTNOTE_DEFINITION.exec(this.slice(start, to))?.[1];
      if (id) starts.push({ id, from: start });
    }
    starts.forEach((start, index) => {
      const end = this.trimEnd(start.from, starts[index + 1]?.from ?? to);
      this.footnotes.push({ id: start.id, position: this.pos(start.from, end) });
    });
  }

  private collectFootnoteRefs(): void {
    const opaque = [...this.opaque].sort((a, b) => a.from - b.from);
    let next = 0;
    for (const match of this.text.matchAll(FOOTNOTE_REF)) {
      const from = match.index;
      while (next < opaque.length && (opaque[next]?.to ?? 0) <= from) next++;
      const range = opaque[next];
      if (range && range.from <= from) continue;
      const to = from + match[0].length;
      this.footnoteRefs.push({ id: match[1] ?? '', position: this.pos(from, to) });
    }
  }

  private resolveReferenceLinks(): void {
    for (const candidate of this.referenceCandidates) {
      const link = this.referenceDefinitions.get(candidate.id.toLowerCase());
      if (link === undefined) continue;
      this.referenceLinks.push({
        id: candidate.id,
        link,
        position: this.pos(candidate.from, candidate.to),
      });
    }
  }

  private readFrontmatter(node: SyntaxNode): void {
    this.frontmatterPosition = this.pos(node.from, node.to);
    const content = node.getChild(MycelNode.FrontmatterContent);
    if (!content) return;
    const document = parseDocument(this.slice(content.from, content.to));
    // Ungültiges YAML ergibt keine Frontmatter statt einer halben.
    if (document.errors.length > 0) return;
    const value: unknown = document.toJS();
    if (!isPlainObject(value)) return;
    this.frontmatter = value;
    this.collectFrontmatterLinks(value, '');
  }

  private collectFrontmatterLinks(value: unknown, key: string): void {
    if (typeof value === 'string') {
      const match = FRONTMATTER_LINK.exec(value);
      if (!match) return;
      const link = (match[1] ?? '').trim();
      this.frontmatterLinks.push({
        key,
        link,
        original: value.trim(),
        displayText: match[2] ?? link,
      });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => this.collectFrontmatterLinks(item, `${key}.${index}`));
    } else if (isPlainObject(value)) {
      for (const [name, item] of Object.entries(value)) {
        this.collectFrontmatterLinks(item, key === '' ? name : `${key}.${name}`);
      }
    }
  }

  private blockIdAtEnd(from: number, to: number): string | undefined {
    const lastLineStart = Math.max(from, this.lines.lineStart(this.lines.lineAt(to)));
    return BLOCK_ID_AT_END.exec(this.slice(lastLineStart, to))?.[1];
  }

  /** Ende ohne abschließenden Leerraum; Lezer zählt Leerzeilen teils zum Block. */
  private trimEnd(from: number, to: number): number {
    let end = to;
    while (end > from && /\s/.test(this.text.charAt(end - 1))) end--;
    return end;
  }

  private slice(from: number, to: number): string {
    return this.text.slice(from, to);
  }

  private pos(from: number, to: number): Pos {
    return this.lines.pos(from, to);
  }

  private result(): CachedMetadata {
    const metadata: CachedMetadata = {};
    if (this.links.length > 0) metadata.links = this.links;
    if (this.embeds.length > 0) metadata.embeds = this.embeds;
    if (this.tags.length > 0) metadata.tags = this.tags;
    if (this.headings.length > 0) metadata.headings = this.headings;
    if (this.sections.length > 0) metadata.sections = this.sections;
    if (this.listItems.length > 0) metadata.listItems = this.listItems;
    if (this.footnotes.length > 0) metadata.footnotes = this.footnotes;
    if (this.footnoteRefs.length > 0) metadata.footnoteRefs = this.footnoteRefs;
    if (this.referenceLinks.length > 0) metadata.referenceLinks = this.referenceLinks;
    if (this.frontmatter) metadata.frontmatter = this.frontmatter;
    if (this.frontmatterPosition) metadata.frontmatterPosition = this.frontmatterPosition;
    if (this.frontmatterLinks.length > 0) metadata.frontmatterLinks = this.frontmatterLinks;
    if (Object.keys(this.blocks).length > 0) metadata.blocks = this.blocks;
    return metadata;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `Ziel%20x.md` → `Ziel x.md`; kaputte Escapes bleiben stehen, statt den Link zu verlieren. */
function decodeLinkTarget(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}
