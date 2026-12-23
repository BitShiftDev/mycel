import { t } from '@mycel/i18n';
import type { SyntaxNode } from '@lezer/common';
import { LineIndex } from '../metadata/line-index';
import { MycelNode, mycelParser } from '../syntax/mycel-syntax';
import { FOOTNOTE_DEFINITION, sectionTypeOf, type SectionType } from '../syntax/section-types';
import {
  HtmlWriter,
  normalizeLabel,
  type FootnoteMarker,
  type LinkReference,
  type WriterContext,
} from './html-writer';
import { sanitizeToFragment } from './sanitize';

/** Abschnittstyp der Leseansicht: die aus dem Index plus die Fußnotenliste am Ende. */
export type ReadingSectionType = SectionType | 'footnotes';

/**
 * Ein oberster Block der Notiz. Die Leseansicht rendert jeden Abschnitt für sich und gibt ihn
 * einzeln an die Post-Processor (Bauplan 6.2, `MarkdownPostProcessor`).
 */
export interface MarkdownSection {
  readonly type: ReadingSectionType;
  /** Erste und letzte Zeile ab 0, wie `MarkdownSectionInformation` sie meldet. */
  readonly lineStart: number;
  readonly lineEnd: number;
  /** Quelltext des Abschnitts. */
  readonly text: string;
  /**
   * Gleich, solange der Abschnitt gleich aussieht. Die Leseansicht behält das DOM eines
   * Abschnitts, dessen Schlüssel sich nicht geändert hat, samt dem, was Plugins hineingehängt haben.
   */
  readonly key: string;
}

export interface MarkdownDocumentOptions {
  /** `true`: ein einfacher Zeilenumbruch bleibt Leerraum, wie in CommonMark; Standard `false`. */
  readonly strictLineBreaks?: boolean;
}

export interface RenderSectionOptions {
  /** Dokument, in dem das Ergebnis erscheint; im Popout ein anderes als im Hauptfenster. */
  readonly document: Document;
  /** Eindeutig je Darstellung; Teil der IDs von Fußnoten, damit zwei Ansichten sich nicht stören. */
  readonly docId: string;
}

interface SectionSource {
  readonly node: SyntaxNode | null;
  readonly footnotes: readonly FootnoteMarker[];
}

interface Footnote {
  readonly number: number;
  /** Markdown der Fußnote: Text der Definition oder einer Inline-Fußnote. */
  readonly content: string;
  references: number;
}

const FOOTNOTE_LINE = /^\[\^([^\]\s]+)\]:[ \t]?/;

/**
 * Eine geparste Notiz für die Leseansicht (Bauplan 5, P2): Abschnitte, Link-Definitionen und
 * Fußnoten. Grundlage ist derselbe Lezer-Baum wie in Editor und Index (Bauplan 7, „Ein Parser,
 * zwei Ausgaben“).
 *
 * Rendern ist Sache des Aufrufers, Abschnitt für Abschnitt: So kann die Leseansicht unveränderte
 * Abschnitte behalten und nur die neuen rendern.
 */
export class MarkdownDocument {
  readonly sections: readonly MarkdownSection[];
  private readonly sources = new WeakMap<MarkdownSection, SectionSource>();
  private readonly references = new Map<string, LinkReference>();
  private readonly footnotes: Footnote[] = [];
  private readonly strictLineBreaks: boolean;
  private readonly lines: LineIndex;

  private constructor(
    readonly text: string,
    options: MarkdownDocumentOptions,
  ) {
    this.strictLineBreaks = options.strictLineBreaks ?? false;
    this.lines = new LineIndex(text);
    this.sections = this.split();
  }

  static parse(text: string, options: MarkdownDocumentOptions = {}): MarkdownDocument {
    return new MarkdownDocument(text, options);
  }

  /**
   * Rendert einen Abschnitt als `div`, wie er in `.markdown-preview-section` steht. Die Klasse
   * `el-<tag>` nennt das erste Element darin (`el-p`, `el-h2`, `el-ul` …); Themes nutzen sie.
   */
  render(section: MarkdownSection, options: RenderSectionOptions): HTMLElement {
    const source = this.sources.get(section);
    if (!source) throw new Error(t('internalErrors.foreignSection'));
    const context = this.context(options.docId, source.footnotes);
    let html = '';
    if (section.type === 'footnotes') html = this.footnoteList(context);
    else if (section.type !== 'footnoteDefinition' && source.node) {
      const lineStart = section.lineStart;
      const writer = new HtmlWriter(
        this.text,
        context,
        (pos) => this.lines.lineAt(pos) - lineStart,
      );
      html = writer.block(source.node);
    }
    const el = options.document.createElement('div');
    el.append(sanitizeToFragment(html, options.document));
    const first = el.firstElementChild;
    if (first) el.classList.add(`el-${first.tagName.toLowerCase()}`);
    if (section.type === 'yaml') el.classList.add('mod-frontmatter', 'mod-ui');
    return el;
  }

  private context(docId: string, footnotes: readonly FootnoteMarker[]): WriterContext {
    return {
      references: this.references,
      docId,
      strictLineBreaks: this.strictLineBreaks,
      footnotes: [...footnotes],
    };
  }

  private split(): MarkdownSection[] {
    const tree = mycelParser.parse(this.text);
    const nodes: { node: SyntaxNode; type: SectionType; from: number; to: number }[] = [];
    const definitions = new Map<string, string>();
    for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
      const to = this.trimEnd(node.from, node.to);
      const type = sectionTypeOf(node.name, this.text.slice(node.from, to));
      if (node.name === 'LinkReference') this.readReference(node);
      if (type === 'footnoteDefinition') this.readFootnoteDefinitions(node.from, to, definitions);
      nodes.push({ node, type, from: node.from, to });
    }

    const numbers = new Map<string, Footnote>();
    const sections = nodes.map(({ node, type, from, to }) => {
      const markers =
        type === 'footnoteDefinition' ? [] : this.numberFootnotes(node, definitions, numbers);
      return this.section(type, from, to, { node, footnotes: markers });
    });
    if (this.footnotes.length > 0) {
      const last = sections.at(-1);
      const line = last ? last.lineEnd : 0;
      const signature = this.footnotes.map((note) => `${note.number}:${note.content}`).join('\n');
      const section: MarkdownSection = {
        type: 'footnotes',
        lineStart: line,
        lineEnd: line,
        text: '',
        key: `footnotes\u0000${signature}`,
      };
      this.sources.set(section, { node: null, footnotes: [] });
      sections.push(section);
    }
    // Ändert sich eine Link-Definition, sehen Abschnitte mit `[Text][id]` anders aus.
    if (this.references.size > 0) {
      const signature = [...this.references].map(([id, ref]) => `${id}=${ref.url}`).join('\n');
      return sections.map((section) => this.withKeySuffix(section, signature));
    }
    return sections;
  }

  private section(
    type: SectionType,
    from: number,
    to: number,
    source: SectionSource,
  ): MarkdownSection {
    const text = this.text.slice(from, to);
    const markers = source.footnotes
      .map((marker) => (marker ? `${marker.number}.${marker.occurrence}` : '-'))
      .join(',');
    const section: MarkdownSection = {
      type,
      lineStart: this.lines.lineAt(from),
      lineEnd: this.lines.lineAt(to),
      text,
      key: `${type}\u0000${text}\u0000${markers}`,
    };
    this.sources.set(section, source);
    return section;
  }

  private withKeySuffix(section: MarkdownSection, suffix: string): MarkdownSection {
    const source = this.sources.get(section);
    const copy = { ...section, key: `${section.key}\u0000${suffix}` };
    if (source) this.sources.set(copy, source);
    return copy;
  }

  /** Vergibt Nummern in Textreihenfolge: je Fußnote eine, Inline-Fußnoten jede für sich. */
  private numberFootnotes(
    node: SyntaxNode,
    definitions: ReadonlyMap<string, string>,
    numbers: Map<string, Footnote>,
  ): FootnoteMarker[] {
    const markers: FootnoteMarker[] = [];
    node.toTree().iterate({
      enter: (ref) => {
        const offset = node.from;
        if (ref.name === MycelNode.FootnoteReference) {
          const label = ref.node.getChild(MycelNode.FootnoteLabel);
          const id = label ? this.text.slice(offset + label.from, offset + label.to) : '';
          const content = definitions.get(id);
          if (content === undefined) {
            markers.push(null);
            return false;
          }
          let footnote = numbers.get(id);
          if (!footnote) {
            footnote = { number: this.footnotes.length + 1, content, references: 0 };
            numbers.set(id, footnote);
            this.footnotes.push(footnote);
          }
          footnote.references++;
          markers.push({ number: footnote.number, occurrence: footnote.references });
          return false;
        }
        if (ref.name === MycelNode.InlineFootnote) {
          const content = ref.node.getChild(MycelNode.InlineFootnoteContent);
          const footnote: Footnote = {
            number: this.footnotes.length + 1,
            content: content ? this.text.slice(offset + content.from, offset + content.to) : '',
            references: 1,
          };
          this.footnotes.push(footnote);
          markers.push({ number: footnote.number, occurrence: 1 });
          return false;
        }
        return undefined;
      },
    });
    return markers;
  }

  /** Jede Zeile `[^id]:` beginnt eine Fußnote; eingerückte Folgezeilen gehören dazu. */
  private readFootnoteDefinitions(from: number, to: number, into: Map<string, string>): void {
    let current: { id: string; lines: string[] } | null = null;
    const flush = () => {
      if (current && !into.has(current.id)) into.set(current.id, current.lines.join('\n'));
    };
    for (const line of this.text.slice(from, to).split('\n')) {
      const match = FOOTNOTE_LINE.exec(line);
      if (match && FOOTNOTE_DEFINITION.test(line)) {
        flush();
        current = { id: match[1] ?? '', lines: [line.slice(match[0].length)] };
      } else if (current) {
        current.lines.push(line.replace(/^ {1,4}/, ''));
      }
    }
    flush();
  }

  private readReference(node: SyntaxNode): void {
    const label = node.getChild('LinkLabel');
    const url = node.getChild('URL');
    if (!label || !url) return;
    const id = normalizeLabel(this.text.slice(label.from + 1, label.to - 1));
    if (id.startsWith('^') || this.references.has(id)) return;
    let target = this.text.slice(url.from, url.to);
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    const title = node.getChild('LinkTitle');
    this.references.set(id, {
      url: target,
      title: title ? this.text.slice(title.from + 1, title.to - 1) : null,
    });
  }

  private footnoteList(context: WriterContext): string {
    const { docId } = context;
    const items = this.footnotes.map((footnote) => {
      // Fußnoten in Fußnoten bekommen keine Nummer; sie bleiben als Text stehen.
      const content = HtmlWriter.blocks(footnote.content, { ...context, footnotes: [] });
      const back =
        `<a href="#fnref-${footnote.number}-${docId}" class="footnote-backref footnote-link">` +
        `↩︎</a>`;
      // Der Rücksprung steht am Ende des letzten Absatzes, nicht in einer eigenen Zeile.
      const body = content.endsWith('</p>')
        ? `${content.slice(0, -'</p>'.length)} ${back}</p>`
        : `${content}${back}`;
      return `<li id="fn-${footnote.number}-${docId}">${body}</li>`;
    });
    return `<section class="footnotes"><hr><ol>${items.join('')}</ol></section>`;
  }

  /** Ende ohne abschließenden Leerraum; Lezer zählt Leerzeilen teils zum Block. */
  private trimEnd(from: number, to: number): number {
    let end = to;
    while (end > from && /\s/.test(this.text.charAt(end - 1))) end--;
    return end;
  }
}
