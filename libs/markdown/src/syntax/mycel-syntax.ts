import { tags as t, Tag } from '@lezer/highlight';
import {
  GFM,
  parser,
  type BlockContext,
  type DelimiterType,
  type Element,
  type InlineContext,
  type Line,
  type MarkdownConfig,
  type MarkdownExtension,
  type MarkdownParser,
} from '@lezer/markdown';

/**
 * Knotennamen der eigenen Syntax im Lezer-Baum. Editor, Index und Leseansicht fragen danach,
 * deshalb stehen sie an einer Stelle (Bauplan 7, „Ein Parser, zwei Ausgaben“).
 *
 * `HiddenComment` heißt nicht `Comment`, weil `@lezer/markdown` diesen Namen schon für
 * HTML-Kommentare vergibt.
 */
export const MycelNode = {
  WikiLink: 'WikiLink',
  Embed: 'Embed',
  WikiLinkMark: 'WikiLinkMark',
  WikiLinkTarget: 'WikiLinkTarget',
  WikiLinkSeparator: 'WikiLinkSeparator',
  WikiLinkAlias: 'WikiLinkAlias',
  Highlight: 'Highlight',
  HighlightMark: 'HighlightMark',
  HiddenComment: 'HiddenComment',
  HiddenCommentMark: 'HiddenCommentMark',
  Hashtag: 'Hashtag',
  HashtagMark: 'HashtagMark',
  Frontmatter: 'Frontmatter',
  FrontmatterMark: 'FrontmatterMark',
  FrontmatterContent: 'FrontmatterContent',
} as const;

/**
 * Highlight-Tags für die eigene Syntax. Sie leiten von bestehenden Tags ab, damit ein Stil, der
 * nur `link` oder `comment` kennt, sie trotzdem sinnvoll färbt.
 */
export const mycelTags = {
  internalLink: Tag.define(t.link),
  embed: Tag.define(t.link),
  highlight: Tag.define(),
  hiddenComment: Tag.define(t.comment),
  hashtag: Tag.define(t.labelName),
  frontmatter: Tag.define(t.meta),
};

const BRACKET_OPEN = 91; // [
const BRACKET_CLOSE = 93; // ]
const BANG = 33; // !
const PIPE = 124; // |
const EQUALS = 61; // =
const PERCENT = 37; // %
const HASH = 35; // #
const NEWLINE = 10;

/** Satzzeichen nach Unicode, wie CommonMark sie für Begrenzer prüft. */
const PUNCTUATION = /[\p{P}\p{S}]/u;
const WHITESPACE_OR_EMPTY = /\s|^$/;

/**
 * Wiki-Links `[[Ziel]]`, `[[Ziel|Alias]]`, `[[Ziel#Überschrift]]`, `[[Ziel#^block]]` und
 * Einbettungen `![[Ziel]]` (Bauplan 7, Markdown-Dialekt). Ein Link endet in derselben Zeile;
 * Abschnitt und Block bleiben Teil des Ziels, die Auflösung übernimmt der Index.
 */
export const WikiLinks: MarkdownConfig = {
  defineNodes: [
    { name: MycelNode.WikiLink, style: { [`${MycelNode.WikiLink}/...`]: mycelTags.internalLink } },
    { name: MycelNode.Embed, style: { [`${MycelNode.Embed}/...`]: mycelTags.embed } },
    { name: MycelNode.WikiLinkMark, style: t.processingInstruction },
    { name: MycelNode.WikiLinkTarget },
    { name: MycelNode.WikiLinkSeparator, style: t.processingInstruction },
    { name: MycelNode.WikiLinkAlias },
  ],
  parseInline: [
    {
      name: MycelNode.WikiLink,
      parse(cx, next, pos) {
        const embed = next === BANG;
        const open = embed ? pos + 1 : pos;
        if ((!embed && next !== BRACKET_OPEN) || cx.char(open) !== BRACKET_OPEN) return -1;
        if (cx.char(open + 1) !== BRACKET_OPEN) return -1;
        return parseWikiLink(cx, pos, open + 2, embed);
      },
      // Vor `Link` und `Image`, sonst wird `[[x]]` als Link-Klammer gelesen.
      before: 'Link',
    },
  ],
};

function parseWikiLink(cx: InlineContext, start: number, contentStart: number, embed: boolean) {
  let close = -1;
  let pipe = -1;
  for (let pos = contentStart; pos < cx.end - 1; pos++) {
    const char = cx.char(pos);
    if (char === NEWLINE) return -1;
    if (char === BRACKET_OPEN && cx.char(pos + 1) === BRACKET_OPEN) return -1;
    if (char === PIPE && pipe < 0) pipe = pos;
    if (char === BRACKET_CLOSE && cx.char(pos + 1) === BRACKET_CLOSE) {
      close = pos;
      break;
    }
  }
  const targetEnd = pipe < 0 ? close : pipe;
  if (close < 0 || cx.slice(contentStart, targetEnd).trim() === '') return -1;

  const children: Element[] = [
    cx.elt(MycelNode.WikiLinkMark, start, contentStart),
    cx.elt(MycelNode.WikiLinkTarget, contentStart, targetEnd),
  ];
  if (pipe >= 0) {
    children.push(cx.elt(MycelNode.WikiLinkSeparator, pipe, pipe + 1));
    if (close > pipe + 1) children.push(cx.elt(MycelNode.WikiLinkAlias, pipe + 1, close));
  }
  children.push(cx.elt(MycelNode.WikiLinkMark, close, close + 2));
  const type = embed ? MycelNode.Embed : MycelNode.WikiLink;
  return cx.addElement(cx.elt(type, start, close + 2, children));
}

const HighlightDelimiter: DelimiterType = {
  resolve: MycelNode.Highlight,
  mark: MycelNode.HighlightMark,
};

/** Hervorhebung `==Text==`; Begrenzerregeln wie beim GFM-Durchstreichen. */
export const Highlights: MarkdownConfig = {
  defineNodes: [
    {
      name: MycelNode.Highlight,
      style: { [`${MycelNode.Highlight}/...`]: mycelTags.highlight },
    },
    { name: MycelNode.HighlightMark, style: t.processingInstruction },
  ],
  parseInline: [
    {
      name: MycelNode.Highlight,
      parse(cx, next, pos) {
        if (next !== EQUALS || cx.char(pos + 1) !== EQUALS || cx.char(pos + 2) === EQUALS) {
          return -1;
        }
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 2, pos + 3);
        const spaceBefore = WHITESPACE_OR_EMPTY.test(before);
        const spaceAfter = WHITESPACE_OR_EMPTY.test(after);
        const punctBefore = PUNCTUATION.test(before);
        const punctAfter = PUNCTUATION.test(after);
        return cx.addDelimiter(
          HighlightDelimiter,
          pos,
          pos + 2,
          !spaceAfter && (!punctAfter || spaceBefore || punctBefore),
          !spaceBefore && (!punctBefore || spaceAfter || punctAfter),
        );
      },
      after: 'Emphasis',
    },
  ],
};

/**
 * Kommentare `%%Text%%`, die nur im Quelltext stehen. Sie reichen über Zeilenumbrüche, aber nicht
 * über das Ende eines Absatzes hinaus; Kommentare über mehrere Absätze folgen mit der Leseansicht
 * (Bauplan 5, P2).
 */
export const HiddenComments: MarkdownConfig = {
  defineNodes: [
    {
      name: MycelNode.HiddenComment,
      style: { [`${MycelNode.HiddenComment}/...`]: mycelTags.hiddenComment },
    },
    { name: MycelNode.HiddenCommentMark, style: t.processingInstruction },
  ],
  parseInline: [
    {
      name: MycelNode.HiddenComment,
      parse(cx, next, pos) {
        if (next !== PERCENT || cx.char(pos + 1) !== PERCENT) return -1;
        const close = cx.slice(pos + 2, cx.end).indexOf('%%');
        if (close < 0) return -1;
        const end = pos + 2 + close + 2;
        return cx.addElement(
          cx.elt(MycelNode.HiddenComment, pos, end, [
            cx.elt(MycelNode.HiddenCommentMark, pos, pos + 2),
            cx.elt(MycelNode.HiddenCommentMark, end - 2, end),
          ]),
        );
      },
      // Vor `InlineCode` und `Emphasis`, damit Markup im Kommentar nicht ausgewertet wird.
      before: 'Escape',
    },
  ],
};

/** Zeichen, aus denen ein Tag besteht: Buchstaben, Ziffern, `_`, `-` und `/` für Unter-Tags. */
const TAG_BODY = /^[\p{L}\p{N}\p{M}_/-]+/u;
const ONLY_DIGITS = /^[\d/]+$/;

/**
 * Tags `#tag` und `#tag/unter-tag`. Davor steht ein Leerraum oder der Zeilenanfang; ein Tag aus
 * reinen Ziffern ist keiner (etwa `#123`).
 */
export const Hashtags: MarkdownConfig = {
  defineNodes: [
    { name: MycelNode.Hashtag, style: { [`${MycelNode.Hashtag}/...`]: mycelTags.hashtag } },
    { name: MycelNode.HashtagMark, style: t.processingInstruction },
  ],
  parseInline: [
    {
      name: MycelNode.Hashtag,
      parse(cx, next, pos) {
        if (next !== HASH || !WHITESPACE_OR_EMPTY.test(cx.slice(pos - 1, pos))) return -1;
        const body = TAG_BODY.exec(cx.slice(pos + 1, cx.end))?.[0];
        if (!body || ONLY_DIGITS.test(body)) return -1;
        const end = pos + 1 + body.length;
        return cx.addElement(
          cx.elt(MycelNode.Hashtag, pos, end, [cx.elt(MycelNode.HashtagMark, pos, pos + 1)]),
        );
      },
    },
  ],
};

const FRONTMATTER_FENCE = /^---\s*$/;
const FRONTMATTER_END = /^(?:---|\.\.\.)\s*$/;

/**
 * YAML-Frontmatter zwischen `---` am Dateianfang. Ohne diese Regel liest CommonMark die erste
 * Zeile als Trennlinie und `titel: x` darüber als Überschrift.
 *
 * Fehlt das schließende `---`, reicht die Frontmatter bis zum Dateiende. Der Block-Parser kann
 * nicht vorausschauen, und beim Tippen ist das der erwartete Zwischenzustand.
 */
export const Frontmatter: MarkdownConfig = {
  defineNodes: [
    {
      name: MycelNode.Frontmatter,
      block: true,
      style: { [`${MycelNode.Frontmatter}/...`]: mycelTags.frontmatter },
    },
    { name: MycelNode.FrontmatterMark, style: t.processingInstruction },
    { name: MycelNode.FrontmatterContent },
  ],
  parseBlock: [
    {
      name: MycelNode.Frontmatter,
      parse: parseFrontmatter,
      before: 'HorizontalRule',
    },
  ],
};

function parseFrontmatter(cx: BlockContext, line: Line): boolean {
  if (cx.lineStart !== 0 || !FRONTMATTER_FENCE.test(line.text)) return false;
  const children: Element[] = [cx.elt(MycelNode.FrontmatterMark, 0, 3)];
  const contentStart = line.text.length + 1;
  let end = line.text.length;
  let closed = false;
  while (cx.nextLine()) {
    const lineEnd = cx.lineStart + line.text.length;
    if (FRONTMATTER_END.test(line.text)) {
      if (cx.lineStart > contentStart) {
        children.push(cx.elt(MycelNode.FrontmatterContent, contentStart, cx.lineStart - 1));
      }
      children.push(cx.elt(MycelNode.FrontmatterMark, cx.lineStart, cx.lineStart + 3));
      end = lineEnd;
      closed = true;
      cx.nextLine();
      break;
    }
    end = lineEnd;
  }
  if (!closed && end > contentStart) {
    children.push(cx.elt(MycelNode.FrontmatterContent, contentStart, end));
  }
  cx.addElement(cx.elt(MycelNode.Frontmatter, 0, end, children));
  return true;
}

/**
 * Die eigene Syntax ohne GFM, für Parser, die GFM schon mitbringen (etwa im Editor über
 * `@codemirror/lang-markdown`).
 */
export const mycelSyntax: MarkdownExtension = [
  Frontmatter,
  WikiLinks,
  Highlights,
  HiddenComments,
  Hashtags,
];

/**
 * Der Markdown-Dialekt von Mycel als Erweiterung für `@lezer/markdown` (Bauplan 7): GFM plus
 * Frontmatter, Wiki-Links, Einbettungen, Hervorhebung, Kommentare und Tags. Block-IDs, Callouts,
 * Mathe und Fußnoten folgen mit Leseansicht und Index (Bauplan 5, P2).
 */
export const mycelMarkdown: MarkdownExtension = [GFM, mycelSyntax];

/** Parser für Index und Leseansicht; der Editor nutzt dieselbe Grammatik über CodeMirror. */
export const mycelParser: MarkdownParser = parser.configure(mycelMarkdown);
