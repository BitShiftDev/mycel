/** Eine Stelle in der Textebene: Stück und Zeichen darin, je für Anfang und Ende. */
export type PdfTextRange = readonly [
  beginIndex: number,
  beginOffset: number,
  endIndex: number,
  endOffset: number,
];

/** Eine markierte Stelle zum Zitieren. */
export interface PdfQuote {
  readonly text: string;
  readonly page: number;
  /** Fehlt, wenn die Markierung über mehrere Seiten geht; der Link führt dann nur zur Seite. */
  readonly range?: PdfTextRange;
}

/** Textstücke einer Seite in der Reihenfolge des Dokuments, wie PDF.js sie anlegt. */
export type PageTexts = readonly {
  readonly page: number;
  readonly texts: readonly HTMLElement[];
}[];

/**
 * Text aus einem PDF als Fließtext: Zeilen werden verbunden, Trennstriche am Zeilenende
 * verschwinden. Vor einem Großbuchstaben bleibt der Strich, das ist meist ein Wort wie
 * „IT-Infrastruktur“, ebenso vor „und“ und „oder“.
 */
export function cleanQuote(text: string): string {
  return text
    .replace(/\u00ad\s*/g, '')
    .replace(/(\p{Ll})[-‐]\s*\n\s*(?!(?:und|oder|bzw)\b)(?=\p{Ll})/gu, '$1')
    .replace(/([\p{L}\d][-‐])\s*\n\s*(?=\p{Lu})/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Point {
  readonly index: number;
  readonly offset: number;
}

/** Wo eine Grenze der Markierung in den Textstücken einer Seite liegt. */
function pointIn(texts: readonly HTMLElement[], range: Range, edge: 'start' | 'end'): Point | null {
  const node = edge === 'start' ? range.startContainer : range.endContainer;
  const offset = edge === 'start' ? range.startOffset : range.endOffset;
  const inside = texts.findIndex((el) => el.contains(node));
  if (inside >= 0) {
    const length = texts[inside]!.textContent.length;
    if (node.nodeType === 3) return { index: inside, offset };
    return { index: inside, offset: offset === 0 ? 0 : length };
  }
  // Die Grenze liegt neben dem Text: Es gilt das nächste Stück innerhalb der Markierung.
  const touched = texts.flatMap((el, index) => (range.intersectsNode(el) ? [index] : []));
  const index = edge === 'start' ? touched[0] : touched.at(-1);
  if (index === undefined) return null;
  return { index, offset: edge === 'start' ? 0 : texts[index]!.textContent.length };
}

/**
 * Was zwischen zwei Textstücken steht. PDF.js setzt am Ende einer Zeile ein `<br>`, aber nicht
 * zwischen Kästen auf einer Folie; dort zeigt nur die Lage, dass etwas Neues beginnt. Stücke, die
 * aneinanderstoßen, gehören zum selben Wort.
 */
function separator(current: HTMLElement, next: HTMLElement): string {
  if (current.nextElementSibling?.tagName === 'BR') return '\n';
  const a = current.getBoundingClientRect();
  const b = next.getBoundingClientRect();
  const height = Math.min(a.height, b.height);
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (overlap < height / 2) return '\n';
  return Math.abs(b.left - a.right) > height * 0.15 ? ' ' : '';
}

/** Der Text zwischen zwei Punkten, je Zeile des PDF eine Zeile. */
function textBetween(texts: readonly HTMLElement[], from: Point, to: Point): string {
  let text = '';
  for (let index = from.index; index <= to.index; index++) {
    const el = texts[index]!;
    const content = el.textContent;
    text += content.slice(
      index === from.index ? from.offset : 0,
      index === to.index ? to.offset : content.length,
    );
    if (index < to.index) text += separator(el, texts[index + 1]!);
  }
  return text;
}

/** Die Markierung eines Fensters als Zitat; `null`, wenn sie nicht im PDF liegt oder leer ist. */
export function quoteFrom(selection: Selection | null, pages: PageTexts): PdfQuote | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const parts = pages.flatMap(({ page, texts }) => {
    if (!texts.some((el) => range.intersectsNode(el))) return [];
    const from = pointIn(texts, range, 'start');
    const to = pointIn(texts, range, 'end');
    return from && to ? [{ page, from, to, text: textBetween(texts, from, to) }] : [];
  });
  const [first] = parts;
  const text = cleanQuote(parts.map((part) => part.text).join('\n'));
  if (!first || text === '') return null;
  if (parts.length > 1) return { text, page: first.page };
  const { from, to } = first;
  return { text, page: first.page, range: [from.index, from.offset, to.index, to.offset] };
}

/** Rechtecke einer Stelle als Anteile der Seite, damit sie jeden Maßstab mitmachen. */
export function rangeBoxes(
  pageEl: HTMLElement,
  texts: readonly HTMLElement[],
  [beginIndex, beginOffset, endIndex, endOffset]: PdfTextRange,
): { left: number; top: number; width: number; height: number }[] {
  const page = pageEl.getBoundingClientRect();
  if (page.width === 0 || page.height === 0) return [];
  return texts.slice(beginIndex, endIndex + 1).flatMap((el, position) => {
    const node = el.firstChild;
    if (node?.nodeType !== 3) return [];
    const index = beginIndex + position;
    const length = node.textContent?.length ?? 0;
    const range = el.ownerDocument.createRange();
    range.setStart(node, Math.min(length, index === beginIndex ? beginOffset : 0));
    range.setEnd(node, Math.min(length, index === endIndex ? endOffset : length));
    return [...range.getClientRects()]
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ left, top, width, height }) => ({
        left: (left - page.left) / page.width,
        top: (top - page.top) / page.height,
        width: width / page.width,
        height: height / page.height,
      }));
  });
}
