import { t } from '@mycel/i18n';

/** Eine Seite einer `.drawio`-Datei. */
export interface DrawioPage {
  readonly name: string;
  /** Das Element `mxGraphModel` mit allen Zellen. */
  readonly model: Element;
}

/** Eine Zelle des Diagramms: Form, Verbindung oder Gruppe. */
export interface DrawioCell {
  readonly id: string;
  readonly parent: string | null;
  readonly kind: 'vertex' | 'edge' | 'layer';
  /** Beschriftung, bei `html=1` als HTML aus der Datei, also ungeprüft. */
  readonly label: string;
  readonly style: ReadonlyMap<string, string>;
  /** Namen ohne Wert am Anfang des Stils, etwa `ellipse`. */
  readonly styleNames: readonly string[];
  readonly source: string | null;
  readonly target: string | null;
  readonly isVisible: boolean;
  readonly isCollapsed: boolean;
  readonly geometry: DrawioGeometry | null;
}

export interface DrawioPoint {
  readonly x: number;
  readonly y: number;
}

export interface DrawioGeometry {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly isRelative: boolean;
  readonly offset: DrawioPoint | null;
  readonly sourcePoint: DrawioPoint | null;
  readonly targetPoint: DrawioPoint | null;
  readonly points: readonly DrawioPoint[];
}

function parseXml(text: string, document: Document): Element {
  const Parser = document.defaultView?.DOMParser ?? DOMParser;
  const xml = new Parser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error(t('drawio.invalid'));
  return xml.documentElement;
}

/** draw.io speichert Seiten wahlweise gepackt: URI-kodiert, mit Deflate gepackt, als Base64. */
async function unpack(packed: string): Promise<string> {
  const bytes = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0));
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('deflate-raw'));
  return decodeURIComponent(await new Response(stream).text());
}

/** Liest die Seiten einer Datei, gepackt oder als lesbares XML. */
export async function readDrawio(text: string, document: Document): Promise<DrawioPage[]> {
  const root = parseXml(text, document);
  if (root.nodeName === 'mxGraphModel')
    return [{ name: t('search.page', { page: 1 }), model: root }];
  const pages: DrawioPage[] = [];
  for (const diagram of root.querySelectorAll('diagram')) {
    const packed = diagram.textContent?.trim() ?? '';
    const model =
      diagram.querySelector('mxGraphModel') ??
      (packed === '' ? null : parseXml(await unpack(packed), document));
    if (model?.nodeName !== 'mxGraphModel') continue;
    pages.push({
      name: diagram.getAttribute('name') || t('search.page', { page: pages.length + 1 }),
      model,
    });
  }
  if (pages.length === 0) throw new Error(t('drawio.empty'));
  return pages;
}

function numberOf(el: Element, name: string): number {
  const value = Number(el.getAttribute(name) ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function pointOf(el: Element | null | undefined): DrawioPoint | null {
  return el ? { x: numberOf(el, 'x'), y: numberOf(el, 'y') } : null;
}

function geometryOf(cell: Element): DrawioGeometry | null {
  const el = cell.querySelector(':scope > mxGeometry');
  if (!el) return null;
  const child = (name: string) => pointOf(el.querySelector(`:scope > mxPoint[as="${name}"]`));
  return {
    x: numberOf(el, 'x'),
    y: numberOf(el, 'y'),
    width: numberOf(el, 'width'),
    height: numberOf(el, 'height'),
    isRelative: el.getAttribute('relative') === '1',
    offset: child('offset'),
    sourcePoint: child('sourcePoint'),
    targetPoint: child('targetPoint'),
    points: [...el.querySelectorAll(':scope > Array[as="points"] > mxPoint')].flatMap(
      (point) => pointOf(point) ?? [],
    ),
  };
}

/** Zerlegt `ellipse;fillColor=#fff;html=1` in Namen und Werte. */
export function parseStyle(style: string): Pick<DrawioCell, 'style' | 'styleNames'> {
  const values = new Map<string, string>();
  const names: string[] = [];
  for (const part of style.split(';')) {
    const equals = part.indexOf('=');
    if (equals > 0) values.set(part.slice(0, equals).trim(), part.slice(equals + 1).trim());
    else if (part.trim() !== '') names.push(part.trim());
  }
  return { style: values, styleNames: names };
}

/** Alle Zellen einer Seite, Eltern vor ihren Kindern wie in der Datei. */
export function readCells(model: Element): DrawioCell[] {
  return [...model.querySelectorAll('mxCell')].map((cell) => {
    // Zellen mit eigenen Eigenschaften stecken in `object`; dort stehen dann Kennung und Text.
    const parent = cell.parentElement;
    const holder = parent && /^(?:object|UserObject)$/.test(parent.nodeName) ? parent : null;
    const isEdge = cell.getAttribute('edge') === '1';
    return {
      id: (holder ?? cell).getAttribute('id') ?? '',
      parent: cell.getAttribute('parent'),
      kind: isEdge ? 'edge' : cell.getAttribute('vertex') === '1' ? 'vertex' : 'layer',
      label: (holder?.getAttribute('label') ?? cell.getAttribute('value')) || '',
      ...parseStyle(cell.getAttribute('style') ?? ''),
      source: cell.getAttribute('source'),
      target: cell.getAttribute('target'),
      isVisible: cell.getAttribute('visible') !== '0',
      isCollapsed: cell.getAttribute('collapsed') === '1',
      geometry: geometryOf(cell),
    };
  });
}
