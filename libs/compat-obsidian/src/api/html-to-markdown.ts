/**
 * Wandelt HTML in Markdown, wie es Mycel schreibt (`htmlToMarkdown` in `obsidian.d.ts`). Plugins
 * nutzen das für eingefügte Webseiten, Importe und Zwischenablage; die Regeln:
 *
 * - Blöcke (Absätze, Überschriften, Listen, Zitate, Code, Tabellen, Linien) stehen durch eine
 *   Leerzeile getrennt, Listen sind eng und rücken mit Tab ein, Aufgaben werden zu `- [ ]`.
 * - Fett `**`, kursiv `*`, durchgestrichen `~~`, markiert `==`, Code in Backticks, Links und Bilder
 *   in Markdown-Schreibweise; interne Links (`a.internal-link[data-href]`) werden zu `[[…]]`.
 * - Unterstrichen, hoch- und tiefgestellt sowie Tasten bleiben als HTML-Tag, weil Markdown dafür
 *   keine Schreibweise hat. Skripte, Styles, Formularfelder und Medien fallen weg.
 * - Text, der sonst als Markdown gelesen würde (`*`, `[`, `$`, `==` …), bekommt einen Backslash.
 *
 * Läuft ohne Netz und ohne Skripte: Ein String wird mit `DOMParser` gelesen, dessen Dokument
 * nichts lädt und nichts ausführt.
 */
export function htmlToMarkdown(html: string | HTMLElement | Document | DocumentFragment): string {
  const root = rootOf(html);
  if (!root) return '';
  const blocks = root.nodeType === ELEMENT_NODE ? blockOf(root as Element) : blocksOf(root);
  return blocks.trim();
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DOCUMENT_NODE = 9;

function rootOf(html: string | Node): Node | null {
  if (typeof html === 'string') {
    return new DOMParser().parseFromString(html, 'text/html').body;
  }
  if (html.nodeType === DOCUMENT_NODE) {
    const document = html as Document;
    return document.body ?? document.documentElement;
  }
  return html;
}

/** Elemente, die samt Inhalt wegfallen. */
const SKIPPED = new Set([
  'audio',
  'button',
  'canvas',
  'datalist',
  'embed',
  'head',
  'iframe',
  'input',
  'link',
  'meta',
  'noscript',
  'object',
  'option',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
  'title',
  'video',
]);

/** Elemente, die einen eigenen Block bilden; alles andere fließt im Text mit. */
const BLOCKS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'center',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'html',
  'li',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);

/** Inline-Elemente, die als HTML stehen bleiben, weil Markdown sie nicht kennt. */
const KEPT_AS_HTML = new Set(['u', 'sub', 'sup', 'kbd', 'ins']);

const tagOf = (el: Element): string => el.localName.toLowerCase();

/** Die Blöcke unter `parent`, durch Leerzeilen getrennt. */
function blocksOf(parent: Node, separator = '\n\n'): string {
  return blockList(parent).join(separator);
}

function blockList(parent: Node): string[] {
  const blocks: string[] = [];
  let inline = '';
  const flush = () => {
    const text = finishInline(inline);
    if (text) blocks.push(text);
    inline = '';
  };
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === TEXT_NODE) {
      inline += escapeText(collapse(child.textContent ?? ''));
      continue;
    }
    if (child.nodeType !== ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = tagOf(el);
    if (SKIPPED.has(tag)) continue;
    if (BLOCKS.has(tag)) {
      flush();
      const block = blockOf(el);
      if (block) blocks.push(block);
    } else {
      inline += inlineOf(el);
    }
  }
  flush();
  return blocks;
}

function blockOf(el: Element): string {
  const tag = tagOf(el);
  if (SKIPPED.has(tag)) return '';
  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const text = singleLine(blocksOf(el, ' '));
      return text ? `${'#'.repeat(Number(tag[1]))} ${text}` : '';
    }
    case 'hr':
      return '---';
    case 'pre':
      return codeBlock(el);
    case 'blockquote': {
      const inner = blocksOf(el);
      if (!inner) return '';
      return inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    }
    case 'ul':
    case 'ol':
    case 'menu':
    case 'dir':
      return list(el);
    case 'li':
      return listItem(el, '- ');
    case 'table':
      return table(el);
    default:
      if (!BLOCKS.has(tag)) return finishInline(inlineOf(el));
      return blocksOf(el);
  }
}

function codeBlock(pre: Element): string {
  const code = pre.querySelector('code') ?? pre;
  const text = (code.textContent ?? '').replace(/\n$/, '');
  const classes = `${code.getAttribute('class') ?? ''} ${pre.getAttribute('class') ?? ''}`;
  const language = /(?:^|\s)(?:language|lang)-([^\s]+)/.exec(classes)?.[1] ?? '';
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}

function list(el: Element): string {
  const ordered = tagOf(el) === 'ol';
  let number = ordered ? Number.parseInt(el.getAttribute('start') ?? '', 10) : 0;
  if (!Number.isFinite(number)) number = 1;
  const items: string[] = [];
  for (const child of Array.from(el.children)) {
    const tag = tagOf(child);
    if (SKIPPED.has(tag)) continue;
    // Eine Liste direkt in der Liste (ungültig, aber häufig) gehört zum Punkt davor.
    if ((tag === 'ul' || tag === 'ol') && items.length > 0) {
      const nested = indent(list(child));
      if (nested) items[items.length - 1] += `\n${nested}`;
      continue;
    }
    const item = listItem(child, ordered ? `${number++}. ` : '- ');
    if (item) items.push(item);
  }
  return items.join('\n');
}

function listItem(li: Element, marker: string): string {
  const checkbox = li.querySelector(
    ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]',
  ) as HTMLInputElement | null;
  if (checkbox) marker += checkbox.hasAttribute('checked') || checkbox.checked ? '[x] ' : '[ ] ';
  const content = blocksOf(li, '\n');
  if (!content) return marker.trimEnd();
  const [first = '', ...rest] = content.split('\n');
  return [marker + first, ...rest.map((line) => (line ? `\t${line}` : line))].join('\n');
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => (line ? `\t${line}` : line))
    .join('\n');
}

function table(el: Element): string {
  const rows = Array.from(el.querySelectorAll('tr')).filter((row) => row.closest('table') === el);
  if (rows.length === 0) return '';
  // Senkrechte Striche trennen Zellen und bekommen einen Backslash. Backslashes aus dem Text sind
  // dann schon verdoppelt (`escapeText`), `a\|b` wird also zu `a\\\|b`; nur in Code bleibt ein
  // Backslash vor dem Strich unvollständig, das kann GFM in Tabellen nicht darstellen.
  const cells = rows.map((row) =>
    Array.from(row.children)
      .filter((cell) => tagOf(cell) === 'td' || tagOf(cell) === 'th')
      .map((cell) => singleLine(blocksOf(cell, ' ')).replace(/\|/g, '\\|')),
  );
  const width = Math.max(1, ...cells.map((row) => row.length));
  const header = rows[0];
  const alignments = Array.from({ length: width }, (_, index) =>
    alignmentOf(header?.children[index] ?? null),
  );
  const line = (row: string[]) =>
    `| ${Array.from({ length: width }, (_, index) => row[index] ?? '').join(' | ')} |`;
  return [line(cells[0] ?? []), `| ${alignments.join(' | ')} |`, ...cells.slice(1).map(line)].join(
    '\n',
  );
}

function alignmentOf(cell: Element | null): string {
  const value = (
    cell?.getAttribute('align') ??
    (cell as HTMLElement | null)?.style?.textAlign ??
    ''
  ).toLowerCase();
  if (value === 'center') return ':---:';
  if (value === 'right') return '---:';
  if (value === 'left') return ':---';
  return '---';
}

/** Ein Inline-Element samt Inhalt; Blöcke darin fließen als Text mit. */
function inlineOf(el: Element): string {
  const tag = tagOf(el);
  if (SKIPPED.has(tag)) return '';
  switch (tag) {
    case 'br':
      return '\n';
    case 'strong':
    case 'b':
      return wrap(inlineChildren(el), '**');
    case 'em':
    case 'i':
    case 'cite':
    case 'dfn':
    case 'var':
      return wrap(inlineChildren(el), '*');
    case 'del':
    case 's':
    case 'strike':
      return wrap(inlineChildren(el), '~~');
    case 'mark':
      return wrap(inlineChildren(el), '==');
    case 'code':
    case 'samp':
    case 'tt':
      return codeSpan(el.textContent ?? '');
    case 'a':
      return link(el);
    case 'img':
      return image(el);
    default:
      if (KEPT_AS_HTML.has(tag)) {
        const inner = inlineChildren(el);
        return inner.trim() ? `<${tag}>${inner}</${tag}>` : inner;
      }
      // Ein Block in Inline-Umgebung (`<a><div>…</div></a>`) trennt mit Leerraum.
      return BLOCKS.has(tag) ? ` ${inlineChildren(el)} ` : inlineChildren(el);
  }
}

function inlineChildren(el: Element): string {
  let result = '';
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === TEXT_NODE) result += escapeText(collapse(child.textContent ?? ''));
    else if (child.nodeType === ELEMENT_NODE) result += inlineOf(child as Element);
  }
  return result;
}

/** Setzt Zeichen außen herum; Leerraum am Rand wandert nach außen, sonst greift Markdown nicht. */
function wrap(content: string, delimiter: string): string {
  const [before, inner, after] = splitEdges(content);
  if (!inner) return content;
  return `${before}${delimiter}${inner}${delimiter}${after}`;
}

function codeSpan(text: string): string {
  const content = collapse(text);
  if (!content.trim()) return content;
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const padding = content.startsWith('`') || content.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${content}${padding}${fence}`;
}

function link(el: Element): string {
  const text = inlineChildren(el);
  const href = el.getAttribute('href')?.trim() ?? '';
  const internal = el.getAttribute('data-href');
  if (internal && el.classList.contains('internal-link')) {
    const label = singleLine(text);
    return label && label !== escapeText(internal) ? `[[${internal}|${label}]]` : `[[${internal}]]`;
  }
  if (!href || /^javascript:/i.test(href)) return text;
  if (!text.trim()) return '';
  const [before, label, after] = splitEdges(text);
  return `${before}[${singleLine(label)}](${destination(href)}${titlePart(el.getAttribute('title'))})${after}`;
}

function image(el: Element): string {
  const src = el.getAttribute('src')?.trim() ?? '';
  if (!src) return '';
  const alt = (el.getAttribute('alt') ?? '').replace(/[[\]\\]/g, '\\$&');
  return `![${singleLine(alt)}](${destination(src)}${titlePart(el.getAttribute('title'))})`;
}

/** Leerraum davor, Inhalt, Leerraum danach. */
function splitEdges(text: string): [string, string, string] {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  return [match?.[1] ?? '', match?.[2] ?? '', match?.[3] ?? ''];
}

/** Linkziele mit Leerzeichen oder unpaarigen Klammern stehen in spitzen Klammern. */
function destination(url: string): string {
  const balanced = (url.match(/\(/g) ?? []).length === (url.match(/\)/g) ?? []).length;
  return /[\s<>]/.test(url) || !balanced ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
}

function titlePart(title: string | null): string {
  return title ? ` "${title.replace(/["\\]/g, '\\$&')}"` : '';
}

/** Leerraum wie im Browser: jede Folge wird ein Leerzeichen. */
function collapse(text: string): string {
  return text.replace(/[\t\n\r\f ]+/g, ' ');
}

function singleLine(text: string): string {
  return text.replace(/\s*\n\s*/g, ' ').trim();
}

/**
 * Maskiert, was in Markdown (und den Erweiterungen von Mycel: Hervorhebung, Mathe, Kommentare)
 * etwas bedeutet. Unterstriche mitten im Wort bleiben, weil sie dort nichts auslösen.
 */
function escapeText(text: string): string {
  return text
    .replace(/[\\`*[\]$]/g, '\\$&')
    .replace(/_/g, (underscore, offset: number, whole: string) =>
      /\w/.test(whole[offset - 1] ?? '') && /\w/.test(whole[offset + 1] ?? '') ? underscore : '\\_',
    )
    .replace(/~(?=~)/g, '\\~')
    .replace(/=(?==)/g, '\\=')
    .replace(/%(?=%)/g, '\\%')
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');
}

/**
 * Schließt einen Absatz ab: Leerraum je Zeile (Zeilen entstehen nur aus `<br>`) zusammenziehen
 * und Zeilenanfänge maskieren, die sonst eine Überschrift, Liste oder ein Zitat würden.
 */
function finishInline(inline: string): string {
  const lines = inline
    .split('\n')
    .map((line) => escapeLineStart(line.replace(/ {2,}/g, ' ').trim()));
  while (lines.length > 0 && !lines[0]) lines.shift();
  while (lines.length > 0 && !lines.at(-1)) lines.pop();
  return lines.join('\n');
}

function escapeLineStart(line: string): string {
  if (/^(#{1,6}(\s|$)|>|[-+](\s|$)|=+$|-{3,}$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}
