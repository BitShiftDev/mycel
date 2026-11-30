/** Optionen für `createEl()` und Verwandte, wie in `obsidian.d.ts` als `DomElementInfo` deklariert. */
export interface DomElementInfo {
  cls?: string | string[];
  text?: string | DocumentFragment;
  attr?: Record<string, string | number | boolean | null>;
  title?: string;
  parent?: Node;
  value?: string;
  type?: string;
  prepend?: boolean;
  placeholder?: string;
  href?: string;
}

/** Wie {@link DomElementInfo}, für SVG-Elemente. */
export interface SvgElementInfo {
  cls?: string | string[];
  attr?: Record<string, string | number | boolean | null>;
  parent?: Node;
  prepend?: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Setzt ein Attribut; `null` entfernt es, wie es `setAttr()` aus der API verlangt. */
export function setAttribute(
  el: Element,
  name: string,
  value: string | number | boolean | null,
): void {
  if (value === null) {
    el.removeAttribute(name);
  } else {
    el.setAttribute(name, String(value));
  }
}

/** Ersetzt den Inhalt durch Text oder ein Fragment. */
export function setContent(el: Node, content: string | DocumentFragment): void {
  if (typeof content === 'string') {
    el.textContent = content;
  } else {
    el.textContent = '';
    el.appendChild(content);
  }
}

/** Klassen aus `cls`, auch als durch Leerzeichen getrennte Liste. */
export function splitClasses(cls: string | string[] | undefined): string[] {
  const list = Array.isArray(cls) ? cls : (cls ?? '').split(' ');
  return list.filter((name) => name.length > 0);
}

/** Dokument, zu dem ein Knoten gehört; ein Dokument ist sein eigenes. */
export function documentOf(node: Node): Document {
  return node.ownerDocument ?? (node as Document);
}

function insert(el: Element, parent: Node | undefined, prepend: boolean | undefined): void {
  if (!parent) return;
  if (prepend) {
    parent.insertBefore(el, parent.firstChild);
  } else {
    parent.appendChild(el);
  }
}

/**
 * Erzeugt ein HTML-Element nach `DomElementInfo` (Bauplan 6.3). Ein String als `info` ist eine
 * Kurzform für `{ cls }`. Grundlage für die globalen Helfer und für alle DOM-Klassen der Schicht.
 */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  info?: DomElementInfo | string,
  callback?: (el: HTMLElementTagNameMap[K]) => void,
): HTMLElementTagNameMap[K] {
  const options = typeof info === 'string' ? { cls: info } : (info ?? {});
  const el = document.createElement(tag);

  const classes = splitClasses(options.cls);
  if (classes.length > 0) el.classList.add(...classes);
  if (options.text !== undefined) setContent(el, options.text);
  if (options.title !== undefined) el.title = options.title;
  if (options.value !== undefined && 'value' in el) el.value = options.value;
  if (options.type !== undefined) el.setAttribute('type', options.type);
  if (options.placeholder !== undefined) el.setAttribute('placeholder', options.placeholder);
  if (options.href !== undefined) el.setAttribute('href', options.href);
  for (const [name, value] of Object.entries(options.attr ?? {})) setAttribute(el, name, value);

  insert(el, options.parent, options.prepend);
  callback?.(el);
  return el;
}

/** Erzeugt ein SVG-Element nach `SvgElementInfo`. */
export function createSvgElement<K extends keyof SVGElementTagNameMap>(
  document: Document,
  tag: K,
  info?: SvgElementInfo | string,
  callback?: (el: SVGElementTagNameMap[K]) => void,
): SVGElementTagNameMap[K] {
  const options = typeof info === 'string' ? { cls: info } : (info ?? {});
  const el = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];

  const classes = splitClasses(options.cls);
  if (classes.length > 0) el.classList.add(...classes);
  for (const [name, value] of Object.entries(options.attr ?? {})) setAttribute(el, name, value);

  insert(el, options.parent, options.prepend);
  callback?.(el);
  return el;
}

/** Kurzform: Element als Kind von `parent` anlegen. */
export function createChild<K extends keyof HTMLElementTagNameMap>(
  parent: Node,
  tag: K,
  info?: DomElementInfo | string,
): HTMLElementTagNameMap[K] {
  const options = typeof info === 'string' ? { cls: info } : (info ?? {});
  return createElement(documentOf(parent), tag, { ...options, parent });
}
