import type { SyntaxNode } from '@lezer/common';
import { MycelNode, mycelParser } from '../syntax/mycel-syntax';
import { mathSource } from '../syntax/math-source';
import { escapeHtml } from './sanitize';

/** Ziel und Titel einer Link-Definition `[id]: ziel "Titel"`. */
export interface LinkReference {
  readonly url: string;
  readonly title: string | null;
}

/** Nummer eines Fußnotenverweises in der Notiz; `null`, wenn die Fußnote nicht definiert ist. */
export type FootnoteMarker = {
  readonly number: number;
  /** Wievielter Verweis auf dieselbe Fußnote, ab 1. */
  readonly occurrence: number;
} | null;

/** Was ein Abschnitt zum Schreiben braucht und mit den anderen teilt. */
export interface WriterContext {
  readonly references: ReadonlyMap<string, LinkReference>;
  /** Eindeutig je Darstellung; Teil der IDs von Fußnoten. */
  readonly docId: string;
  /** `true`: ein einfacher Zeilenumbruch bleibt Leerraum, wie in CommonMark. */
  readonly strictLineBreaks: boolean;
  /** Fußnotenverweise des Abschnitts in Textreihenfolge; wird beim Schreiben abgearbeitet. */
  readonly footnotes: FootnoteMarker[];
}

/** Ohne Frontmatter: In Zitaten und Fußnoten ist `---` am Anfang eine Trennlinie. */
const innerParser = mycelParser.configure({ remove: [MycelNode.Frontmatter] });

/** Schema wie `https:` oder `mailto:`: ein externer Link, kein Verweis in den Vault. */
export const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
/** Block-ID am Ende der letzten Zeile eines Blocks: `Text ^abc-1`; die Leseansicht zeigt sie nicht. */
const BLOCK_ID_AT_END = /[ \t]*(?:^|(?<=\s))\^[A-Za-z0-9-]+[ \t]*$/;
/** Kopfzeile eines Callouts ohne `>`: `[!note]`, `[!tip|meta]- Titel`. */
const CALLOUT_HEADER = /^\[!([^\]|\s]+)(?:\|([^\]]*))?\]([+-]?)[ \t]*(.*)$/;
/** Größenangabe in Einbettungen und Bildern: `300` oder `300x200`. */
const SIZE = /^(\d+)(?:x(\d+))?$/;
const QUOTE_PREFIX = /^[ \t]*>[ \t]?/;
const BLANK_LINE = /\n[ \t]*\n/;
const EMAIL = /^[^\s@]+@[^\s@]+$/;

const SIMPLE_INLINE: Readonly<Record<string, readonly [tag: string, mark: string]>> = {
  Emphasis: ['em', 'EmphasisMark'],
  StrongEmphasis: ['strong', 'EmphasisMark'],
  Strikethrough: ['del', 'StrikethroughMark'],
  [MycelNode.Highlight]: ['mark', MycelNode.HighlightMark],
};

/** Knoten ohne sichtbare Ausgabe in der Leseansicht. */
const SILENT_NODES = new Set([
  'Comment',
  'CommentBlock',
  'ProcessingInstruction',
  'ProcessingInstructionBlock',
  'LinkReference',
  'QuoteMark',
  MycelNode.HiddenComment,
]);

/** Attribut mit maskiertem Wert, mit führendem Leerzeichen. */
function attr(name: string, value: string): string {
  return ` ${name}="${escapeHtml(value)}"`;
}

/** `Ziel%20x.md` → `Ziel x.md`; kaputte Escapes bleiben stehen, statt den Link zu verlieren. */
export function decodeLinkTarget(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

/** Anzeige eines Wiki-Links ohne Alias: `Notiz#Abschnitt` → `Notiz > Abschnitt`. */
function wikiLinkText(target: string): string {
  const parts = target.split('#').map((part) => part.trim());
  return parts.filter((part) => part !== '').join(' > ');
}

/** Normalisierte Bezeichnung einer Link-Definition, wie CommonMark sie vergleicht. */
export function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Callout-Typ ohne Titel: `note` → `Note`, wie ihn die Leseansicht als Überschrift zeigt. */
function defaultCalloutTitle(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
}

/**
 * Schreibt Markdown aus dem Lezer-Baum als HTML-Text (Bauplan 7, „Ein Parser, zwei Ausgaben“).
 * Das Ergebnis läuft immer durch den Sanitizer, weil rohes HTML aus der Notiz darin steht.
 *
 * Die Klassen folgen der Struktur, die Themes und Plugins in der Leseansicht erwarten
 * (`internal-link`, `internal-embed`, `callout`, `task-list-item`, `footnote-ref` …; Bauplan 6.3).
 */
export class HtmlWriter {
  /**
   * @param text Quelltext, auf den sich die Positionen im Baum beziehen.
   * @param lineOffset Zeile des Abschnitts im Text, für `data-line` an Aufgaben; `null` in
   *   nachgeparsten Teilen (Zitate, Fußnoten), deren Zeilen nicht mehr zur Notiz passen.
   */
  constructor(
    private readonly text: string,
    private readonly context: WriterContext,
    private readonly lineOffset: ((pos: number) => number) | null,
  ) {}

  /** Parst einen Teiltext neu und schreibt seine Blöcke, etwa den Inhalt eines Zitats. */
  static blocks(text: string, context: WriterContext): string {
    const writer = new HtmlWriter(text, context, null);
    const tree = innerParser.parse(text);
    const parts: string[] = [];
    for (let child = tree.topNode.firstChild; child; child = child.nextSibling) {
      parts.push(writer.block(child));
    }
    return parts.join('');
  }

  /** Parst eine Zeile neu und schreibt sie ohne Absatz, etwa den Titel eines Callouts. */
  static inlineText(text: string, context: WriterContext): string {
    const writer = new HtmlWriter(text, context, null);
    const paragraph = innerParser.parse(text).topNode.firstChild;
    if (!paragraph || paragraph.name !== 'Paragraph') return escapeHtml(text);
    return writer.inline(paragraph, paragraph.from, paragraph.to);
  }

  block(node: SyntaxNode): string {
    const name = node.name;
    if (SILENT_NODES.has(name)) return '';
    if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) {
      return this.heading(node);
    }
    switch (name) {
      case 'Paragraph':
        return this.paragraph(node, true);
      case 'Blockquote':
        return this.blockquote(node);
      case 'BulletList':
      case 'OrderedList':
        return this.list(node);
      case 'FencedCode':
        return this.fencedCode(node);
      case 'CodeBlock':
        return this.indentedCode(node);
      case 'HorizontalRule':
        return '<hr>';
      case 'Table':
        return this.table(node);
      case 'HTMLBlock':
        return this.slice(node.from, node.to);
      case MycelNode.Frontmatter:
        return this.frontmatter(node);
      case MycelNode.BlockMath:
        return `<div class="math math-block">${escapeHtml(mathSource(this.text, node))}</div>`;
      default:
        return `<p dir="auto">${escapeHtml(this.slice(node.from, node.to))}</p>`;
    }
  }

  /** Inhalt eines Knotens zwischen `from` und `to`: Text und Kinder, die darin liegen. */
  inline(parent: SyntaxNode, from: number, to: number): string {
    let html = '';
    let pos = from;
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.to <= from) continue;
      if (child.from >= to) break;
      if (child.from > pos) html += this.textRun(pos, child.from);
      html += this.inlineNode(child);
      pos = child.to;
    }
    if (pos < to) html += this.textRun(pos, to);
    return html;
  }

  private inlineNode(node: SyntaxNode): string {
    const name = node.name;
    if (SILENT_NODES.has(name)) return '';
    const simple = SIMPLE_INLINE[name];
    if (simple) {
      const [tag, mark] = simple;
      const marks = node.getChildren(mark);
      const from = marks[0]?.to ?? node.from;
      const to = marks.length > 1 ? (marks.at(-1)?.from ?? node.to) : node.to;
      return `<${tag}>${this.inline(node, from, to)}</${tag}>`;
    }
    switch (name) {
      case 'InlineCode':
        return this.inlineCode(node);
      case 'Link':
        return this.link(node);
      case 'Image':
        return this.image(node);
      case 'Autolink':
      case 'URL':
        return this.autolink(node);
      case MycelNode.WikiLink:
        return this.wikiLink(node);
      case MycelNode.Embed:
        return this.embed(node);
      case MycelNode.Hashtag: {
        const tag = this.slice(node.from, node.to);
        return `<a${attr('href', tag)} class="tag" target="_blank">${escapeHtml(tag)}</a>`;
      }
      case MycelNode.InlineMath: {
        // `$$…$$` im Absatz setzt die Formel abgesetzt, bleibt aber im Satz stehen.
        const display = this.text.startsWith('$$', node.from) ? 'math-block' : 'math-inline';
        return `<span class="math ${display}">${escapeHtml(mathSource(this.text, node))}</span>`;
      }
      case MycelNode.FootnoteReference:
        return this.footnoteReference(node);
      case MycelNode.InlineFootnote:
        return this.footnoteReference(node);
      case 'Escape':
        return escapeHtml(this.slice(node.from + 1, node.to));
      case 'Entity':
      case 'HTMLTag':
        return this.slice(node.from, node.to);
      case 'HardBreak':
        return '<br>';
      default:
        return this.inline(node, node.from, node.to);
    }
  }

  /** Text zwischen Knoten; einfache Zeilenumbrüche werden zu `<br>`, außer im strikten Modus. */
  private textRun(from: number, to: number): string {
    const lines = this.slice(from, to).split('\n');
    if (lines.length === 1) return escapeHtml(lines[0] ?? '');
    const separator = this.context.strictLineBreaks ? '\n' : '<br>\n';
    return lines
      .map((line, index) => {
        let part = line;
        if (index > 0) part = part.trimStart();
        if (index < lines.length - 1) part = part.trimEnd();
        return escapeHtml(part);
      })
      .join(separator);
  }

  private paragraph(node: SyntaxNode, wrap: boolean): string {
    const end = this.withoutBlockId(node.from, node.to);
    if (end <= node.from) return '';
    const content = this.inline(node, node.from, end);
    return wrap ? `<p dir="auto">${content}</p>` : content;
  }

  /** Ende eines Blocks ohne Block-ID am Schluss; die ID bleibt im Text, aber unsichtbar. */
  private withoutBlockId(from: number, to: number): number {
    const lastLineStart = Math.max(from, this.text.lastIndexOf('\n', to - 1) + 1);
    const match = BLOCK_ID_AT_END.exec(this.slice(lastLineStart, to));
    if (!match) return to;
    return lastLineStart + match.index;
  }

  private heading(node: SyntaxNode): string {
    const level = Number(node.name.slice(-1));
    const marks = node.getChildren('HeaderMark');
    let from = node.from;
    let to = node.to;
    if (node.name.startsWith('ATX')) {
      const open = marks[0];
      if (open && open.from === node.from) from = open.to;
      const close = marks.length > 1 ? marks.at(-1) : undefined;
      if (close) to = close.from;
    } else {
      const underline = marks.at(-1);
      if (underline) to = underline.from;
    }
    while (from < to && /\s/.test(this.text.charAt(from))) from++;
    while (to > from && /\s/.test(this.text.charAt(to - 1))) to--;
    const plain = this.slice(from, to).replace(/\s*\n\s*/g, ' ');
    const content = this.inline(node, from, to);
    return `<h${level}${attr('data-heading', plain)} dir="auto">${content}</h${level}>`;
  }

  private blockquote(node: SyntaxNode): string {
    const inner = this.slice(node.from, node.to)
      .split('\n')
      .map((line) => line.replace(QUOTE_PREFIX, ''))
      .join('\n');
    const newline = inner.indexOf('\n');
    const firstLine = newline < 0 ? inner : inner.slice(0, newline);
    const callout = CALLOUT_HEADER.exec(firstLine.trim());
    if (!callout) {
      return `<blockquote dir="auto">${HtmlWriter.blocks(inner, this.context)}</blockquote>`;
    }
    const [, type = 'note', metadata = '', fold = '', title = ''] = callout;
    const rest = newline < 0 ? '' : inner.slice(newline + 1);
    const classes = ['callout'];
    if (fold) classes.push('is-collapsible');
    if (fold === '-') classes.push('is-collapsed');
    const titleHtml = title.trim()
      ? HtmlWriter.inlineText(title.trim(), this.context)
      : escapeHtml(defaultCalloutTitle(type));
    const foldHtml = fold
      ? `<div class="callout-fold${fold === '-' ? ' is-collapsed' : ''}"></div>`
      : '';
    const content = rest.trim() ? HtmlWriter.blocks(rest, this.context) : '';
    return (
      `<div${attr('data-callout-metadata', metadata)}${attr('data-callout-fold', fold)}` +
      `${attr('data-callout', type.toLowerCase())} class="${classes.join(' ')}">` +
      `<div class="callout-title" dir="auto"><div class="callout-icon"></div>` +
      `<div class="callout-title-inner">${titleHtml}</div>${foldHtml}</div>` +
      (content ? `<div class="callout-content">${content}</div>` : '') +
      `</div>`
    );
  }

  private list(node: SyntaxNode): string {
    const ordered = node.name === 'OrderedList';
    const items = node.getChildren('ListItem');
    const loose = this.isLoose(items);
    let open = ordered ? '<ol' : '<ul';
    if (ordered) {
      const start = Number.parseInt(this.slice(items[0]?.from ?? 0, items[0]?.to ?? 0), 10);
      if (Number.isFinite(start) && start !== 1) open += attr('start', String(start));
    }
    const body = items.map((item) => this.listItem(item, loose)).join('');
    return `${open}>${body}</${ordered ? 'ol' : 'ul'}>`;
  }

  /** Locker ist eine Liste, wenn zwischen Punkten oder Blöcken eines Punkts Leerzeilen stehen. */
  private isLoose(items: SyntaxNode[]): boolean {
    const blocks: SyntaxNode[] = [];
    items.forEach((item, index) => {
      const children: SyntaxNode[] = [];
      for (let child = item.firstChild; child; child = child.nextSibling) {
        if (child.name !== 'ListMark') children.push(child);
      }
      for (let i = 1; i < children.length; i++) {
        const previous = children[i - 1];
        const current = children[i];
        if (previous && current && BLANK_LINE.test(this.slice(previous.to, current.from))) {
          blocks.push(current);
        }
      }
      const next = items[index + 1];
      const last = children.at(-1) ?? item;
      if (next && BLANK_LINE.test(this.slice(last.to, next.from))) blocks.push(next);
    });
    return blocks.length > 0;
  }

  private listItem(item: SyntaxNode, loose: boolean): string {
    const task = item.getChild('Task');
    const attributes: string[] = [];
    const line = this.lineOffset ? this.lineOffset(item.from) : null;
    if (line !== null) attributes.push(attr('data-line', String(line)));
    let content = '';
    if (task) {
      const marker = task.getChild('TaskMarker');
      const state = marker ? this.slice(marker.from + 1, marker.from + 2) : ' ';
      const checked = state !== ' ';
      attributes.push(
        attr('data-task', state),
        ` class="task-list-item${checked ? ' is-checked' : ''}"`,
      );
      const box =
        `<input${line !== null ? attr('data-line', String(line)) : ''} type="checkbox"` +
        ` class="task-list-item-checkbox"${checked ? ' checked' : ''}>`;
      let from = marker?.to ?? task.from;
      if (this.text.charAt(from) === ' ') from++;
      const end = this.withoutBlockId(from, task.to);
      const text = this.inline(task, from, Math.max(from, end));
      content += box + (loose ? `<p dir="auto">${text}</p>` : text);
    }
    for (let child = item.firstChild; child; child = child.nextSibling) {
      if (child.name === 'ListMark' || child.name === 'Task') continue;
      content +=
        child.name === 'Paragraph' && !loose ? this.paragraph(child, false) : this.block(child);
    }
    return `<li${attributes.join('')} dir="auto">${content}</li>`;
  }

  private fencedCode(node: SyntaxNode): string {
    const info = node.getChild('CodeInfo');
    const language = info ? (this.slice(info.from, info.to).trim().split(/\s+/)[0] ?? '') : '';
    const lines = this.slice(node.from, node.to).split('\n');
    const closed = node.getChildren('CodeMark').length > 1;
    const body = lines.slice(1, closed ? -1 : undefined);
    const indent = node.from - (this.text.lastIndexOf('\n', node.from - 1) + 1);
    const code = body.map((line) => dedent(line, indent)).join('\n');
    const cls = language ? attr('class', `language-${language}`) : '';
    return `<pre${cls}><code${cls}>${escapeHtml(code)}${code ? '\n' : ''}</code></pre>`;
  }

  private indentedCode(node: SyntaxNode): string {
    const lineStart = this.text.lastIndexOf('\n', node.from - 1) + 1;
    const lines = this.slice(lineStart, node.to).split('\n');
    const base = node.from - lineStart;
    const indent = base >= 4 ? base : base + 4;
    const code = lines.map((line) => dedent(line, indent)).join('\n');
    return `<pre><code>${escapeHtml(code)}\n</code></pre>`;
  }

  private table(node: SyntaxNode): string {
    const header = node.getChild('TableHeader');
    const delimiter = node.getChildren('TableDelimiter').find((child) => child.parent === node);
    const alignments = delimiter
      ? this.slice(delimiter.from, delimiter.to)
          .replace(/^\s*\|/, '')
          .replace(/\|\s*$/, '')
          .split('|')
          .map((cell) => {
            const trimmed = cell.trim();
            const left = trimmed.startsWith(':');
            const right = trimmed.endsWith(':');
            if (left && right) return 'center';
            if (right) return 'right';
            return left ? 'left' : '';
          })
      : [];
    const columns = header ? this.tableCells(header).length : alignments.length;
    const row = (rowNode: SyntaxNode, tag: 'th' | 'td') => {
      const cells = this.tableCells(rowNode);
      let html = '<tr>';
      for (let index = 0; index < columns; index++) {
        const cell = cells[index];
        const align = alignments[index];
        const style = align ? attr('style', `text-align: ${align};`) : '';
        const content = cell ? this.inline(cell, cell.from, cell.to) : '';
        html += `<${tag}${style} dir="auto">${content}</${tag}>`;
      }
      return `${html}</tr>`;
    };
    const head = header ? `<thead>${row(header, 'th')}</thead>` : '';
    const rows = node.getChildren('TableRow').map((rowNode) => row(rowNode, 'td'));
    return `<table>${head}${rows.length > 0 ? `<tbody>${rows.join('')}</tbody>` : ''}</table>`;
  }

  /** Zellen einer Tabellenzeile nach Spalte; leere Zellen haben keinen Knoten. */
  private tableCells(row: SyntaxNode): (SyntaxNode | null)[] {
    const cells: (SyntaxNode | null)[] = [];
    let column = 0;
    let first = true;
    for (let child = row.firstChild; child; child = child.nextSibling) {
      if (child.name === 'TableDelimiter') {
        if (!first) column++;
      } else if (child.name === 'TableCell') {
        while (cells.length < column) cells.push(null);
        cells[column] = child;
      }
      first = false;
    }
    return cells;
  }

  private frontmatter(node: SyntaxNode): string {
    const content = node.getChild(MycelNode.FrontmatterContent);
    const yaml = content ? this.slice(content.from, content.to) : '';
    return (
      `<pre class="frontmatter language-yaml"><code class="language-yaml">` +
      `${escapeHtml(yaml)}</code></pre>`
    );
  }

  private inlineCode(node: SyntaxNode): string {
    const marks = node.getChildren('CodeMark');
    const from = marks[0]?.to ?? node.from;
    const to = marks.length > 1 ? (marks.at(-1)?.from ?? node.to) : node.to;
    let code = this.slice(from, to).replace(/\n/g, ' ');
    // CommonMark: je ein Leerzeichen innen fällt weg, wenn auf beiden Seiten eines steht.
    if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
      code = code.slice(1, -1);
    }
    return `<code>${escapeHtml(code)}</code>`;
  }

  /** `[Text](Ziel)` und `[Text][id]`; ohne Ziel bleibt der Text, wie er dasteht. */
  private link(node: SyntaxNode): string {
    const marks = node.getChildren('LinkMark');
    const labelFrom = marks[0]?.to ?? node.from;
    const labelTo = marks[1]?.from ?? node.to;
    const destination = this.destination(node, labelFrom, labelTo);
    if (!destination) return escapeHtml(this.slice(node.from, node.to));
    const label = this.inline(node, labelFrom, labelTo);
    const title = destination.title ? attr('aria-label', destination.title) : '';
    if (URL_SCHEME.test(destination.url)) {
      return (
        `<a${attr('href', destination.url)} class="external-link" target="_blank"${title}>` +
        `${label}</a>`
      );
    }
    const target = decodeLinkTarget(destination.url);
    return (
      `<a${attr('data-href', target)}${attr('href', destination.url)} class="internal-link"` +
      `${title}>${label}</a>`
    );
  }

  private destination(node: SyntaxNode, labelFrom: number, labelTo: number): LinkReference | null {
    const url = node.getChild('URL');
    if (url) {
      let target = this.slice(url.from, url.to);
      if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
      const title = node.getChild('LinkTitle');
      return { url: target, title: title ? this.slice(title.from + 1, title.to - 1) : null };
    }
    const label = node.getChild('LinkLabel');
    const id = label ? this.slice(label.from + 1, label.to - 1) : this.slice(labelFrom, labelTo);
    return this.context.references.get(normalizeLabel(id)) ?? null;
  }

  /** `![Alt](Ziel)`: Bilder von außen direkt, Dateien im Vault als Einbettung. */
  private image(node: SyntaxNode): string {
    const marks = node.getChildren('LinkMark');
    const altFrom = marks[0]?.to ?? node.from;
    const altTo = marks[1]?.from ?? node.to;
    const destination = this.destination(node, altFrom, altTo);
    if (!destination) return escapeHtml(this.slice(node.from, node.to));
    let alt = this.slice(altFrom, altTo);
    let size = '';
    const pipe = alt.lastIndexOf('|');
    const sizeMatch = pipe >= 0 ? SIZE.exec(alt.slice(pipe + 1).trim()) : null;
    if (sizeMatch) {
      alt = alt.slice(0, pipe);
      size = sizeAttributes(sizeMatch);
    }
    if (URL_SCHEME.test(destination.url)) {
      return `<img${attr('src', destination.url)}${attr('alt', alt)}${size}>`;
    }
    const target = decodeLinkTarget(destination.url);
    return `<span${attr('src', target)}${attr('alt', alt)}${size} class="internal-embed"></span>`;
  }

  private autolink(node: SyntaxNode): string {
    const url = node.name === 'URL' ? node : node.getChild('URL');
    if (!url) return escapeHtml(this.slice(node.from, node.to));
    const text = this.slice(url.from, url.to);
    let href = text;
    if (!URL_SCHEME.test(text)) {
      if (EMAIL.test(text)) href = `mailto:${text}`;
      else href = `https://${text}`;
    }
    return `<a${attr('href', href)} class="external-link" target="_blank">${escapeHtml(text)}</a>`;
  }

  private wikiLink(node: SyntaxNode): string {
    const target = node.getChild(MycelNode.WikiLinkTarget);
    const alias = node.getChild(MycelNode.WikiLinkAlias);
    if (!target) return escapeHtml(this.slice(node.from, node.to));
    const link = this.slice(target.from, target.to).trim();
    const text = alias ? this.slice(alias.from, alias.to) : wikiLinkText(link);
    return (
      `<a${attr('data-href', link)}${attr('href', link)} class="internal-link">` +
      `${escapeHtml(text)}</a>`
    );
  }

  private embed(node: SyntaxNode): string {
    const target = node.getChild(MycelNode.WikiLinkTarget);
    const alias = node.getChild(MycelNode.WikiLinkAlias);
    if (!target) return escapeHtml(this.slice(node.from, node.to));
    const link = this.slice(target.from, target.to).trim();
    const text = alias ? this.slice(alias.from, alias.to).trim() : '';
    const size = SIZE.exec(text);
    return (
      `<span${attr('src', link)}${attr('alt', text || link)}` +
      `${size ? sizeAttributes(size) : ''} class="internal-embed"></span>`
    );
  }

  /** `[^id]` und `^[Text]`: hochgestellte Nummer mit Sprung zur Fußnote am Ende. */
  private footnoteReference(node: SyntaxNode): string {
    const marker = this.context.footnotes.shift();
    if (!marker) return escapeHtml(this.slice(node.from, node.to));
    const { docId } = this.context;
    const { number, occurrence } = marker;
    const id =
      occurrence > 1 ? `fnref-${number}-${occurrence}-${docId}` : `fnref-${number}-${docId}`;
    return (
      `<sup${attr('id', id)} class="footnote-ref"${attr('data-footnote-id', id)}>` +
      `<a${attr('href', `#fn-${number}-${docId}`)} class="footnote-link">${number}</a></sup>`
    );
  }

  private slice(from: number, to: number): string {
    return this.text.slice(from, to);
  }
}

function sizeAttributes(match: RegExpExecArray): string {
  const [, width = '', height] = match;
  return attr('width', width) + (height ? attr('height', height) : '');
}

/** Entfernt bis zu `indent` Leerzeichen am Zeilenanfang. */
function dedent(line: string, indent: number): string {
  let index = 0;
  while (index < indent && index < line.length && line.charAt(index) === ' ') index++;
  return line.slice(index);
}
