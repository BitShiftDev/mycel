import moment from 'moment';
import { globalI18n } from '../api/i18n';
import { onNodeInserted } from './node-inserted';
import {
  createElement,
  createSvgElement,
  documentOf,
  setAttribute,
  setContent,
  splitClasses,
  type DomElementInfo,
  type SvgElementInfo,
} from './create-element';

/**
 * Globale Erweiterungen von Browser-Objekten, die `obsidian.d.ts` im Block `declare global`
 * deklariert und auf die sich Plugins verlassen (Bauplan 6.3): `el.createDiv()`, `empty()`,
 * `addClass()`, `[].contains()`, `activeDocument`, `sleep()` …
 *
 * Müssen vor dem ersten Plugin existieren. Vorhandene Eigenschaften werden nie überschrieben,
 * neue sind nicht aufzählbar, damit `for … in` über Arrays und Objekte unverändert bleibt.
 */
export function installDomExtensions(win: Window & typeof globalThis): void {
  if (installed.has(win)) return;
  installed.add(win);

  define(win.Node.prototype, nodeMethods);
  defineGetters(win.Node.prototype, nodeGetters);
  define(win.Element.prototype, elementMethods);
  define(win.HTMLElement.prototype, htmlElementMethods);
  defineGetters(win.HTMLElement.prototype, htmlElementGetters);
  define(win.SVGElement.prototype, cssMethods);
  define(win.DocumentFragment.prototype, fragmentMethods);
  define(win.Document.prototype, { on: delegateOn, off: delegateOff });
  defineGetters(win.Event.prototype, eventGetters);
  defineGetters(win.UIEvent.prototype, uiEventGetters);
  define(win.UIEvent.prototype, uiEventMethods);

  define(win.Array.prototype, arrayMethods);
  define(win.Array, { combine: <T>(arrays: T[][]): T[] => arrays.flat() as T[] });
  define(win.Math, {
    clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max),
    square: (value: number) => value * value,
  });
  define(win.String, { isString: (obj: unknown) => typeof obj === 'string' });
  define(win.String.prototype, stringMethods);
  define(win.Number, { isNumber: (obj: unknown) => typeof obj === 'number' });
  define(win.Object, objectMethods);

  const doc = win.document;
  define(win, {
    // Dieselbe Instanz wie `require('obsidian').moment`; manche Plugins greifen global zu.
    moment,
    i18next: globalI18n(),
    activeWindow: win,
    activeDocument: doc,
    sleep: (ms: number) => new Promise<void>((resolve) => win.setTimeout(resolve, ms)),
    nextFrame: () => new Promise<void>((resolve) => win.requestAnimationFrame(() => resolve())),
    isBoolean: (obj: unknown) => typeof obj === 'boolean',
    fish: (selector: string) => doc.querySelector<HTMLElement>(selector),
    fishAll: (selector: string) => [...doc.querySelectorAll<HTMLElement>(selector)],
    ready: (fn: () => unknown) => {
      if (doc.readyState === 'loading') {
        doc.addEventListener('DOMContentLoaded', () => fn(), { once: true });
      } else {
        fn();
      }
    },
    createEl: <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      info?: DomElementInfo | string,
      callback?: (el: HTMLElementTagNameMap[K]) => void,
    ) => createElement(doc, tag, info, callback),
    createDiv: (info?: DomElementInfo | string, callback?: (el: HTMLDivElement) => void) =>
      createElement(doc, 'div', info, callback),
    createSpan: (info?: DomElementInfo | string, callback?: (el: HTMLSpanElement) => void) =>
      createElement(doc, 'span', info, callback),
    createSvg: <K extends keyof SVGElementTagNameMap>(
      tag: K,
      info?: SvgElementInfo | string,
      callback?: (el: SVGElementTagNameMap[K]) => void,
    ) => createSvgElement(doc, tag, info, callback),
    createFragment: (callback?: (el: DocumentFragment) => void) => {
      const fragment = doc.createDocumentFragment();
      callback?.(fragment);
      return fragment;
    },
  });
}

const installed = new WeakSet<Window>();

function define(target: object, members: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(members)) {
    if (name in target) continue;
    Object.defineProperty(target, name, {
      value,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
}

function defineGetters(target: object, getters: Record<string, (this: never) => unknown>): void {
  for (const [name, get] of Object.entries(getters)) {
    if (name in target) continue;
    Object.defineProperty(target, name, { get, configurable: true, enumerable: false });
  }
}

const nodeMethods = {
  detach(this: ChildNode) {
    this.remove();
  },
  empty(this: Node) {
    while (this.firstChild) this.removeChild(this.firstChild);
  },
  insertAfter<T extends Node>(this: Node, node: T, child: Node | null): T {
    return this.insertBefore(node, child ? child.nextSibling : this.firstChild);
  },
  indexOf(this: Node, other: Node): number {
    return Array.prototype.indexOf.call(this.childNodes, other);
  },
  setChildrenInPlace(this: Node, children: Node[]) {
    // Bestehende Knoten bleiben erhalten, wenn sie in `children` vorkommen; so behalten sie
    // Fokus und Scroll-Position.
    let current = this.firstChild;
    for (const child of children) {
      if (child === current) {
        current = current.nextSibling;
      } else {
        this.insertBefore(child, current);
      }
    }
    while (current) {
      const next = current.nextSibling;
      this.removeChild(current);
      current = next;
    }
  },
  appendText(this: Node, val: string) {
    this.appendChild(documentOf(this).createTextNode(val));
  },
  instanceOf(this: Node, type: abstract new (...args: never[]) => unknown): boolean {
    // Elemente aus Popout-Fenstern haben eigene Konstruktoren; deshalb zusätzlich nach Namen.
    if (this instanceof type) return true;
    const win = documentOf(this).defaultView as unknown as Record<string, unknown> | null;
    const local = win?.[type.name];
    return typeof local === 'function' && this instanceof (local as typeof type);
  },
  createEl<K extends keyof HTMLElementTagNameMap>(
    this: Node,
    tag: K,
    info?: DomElementInfo | string,
    callback?: (el: HTMLElementTagNameMap[K]) => void,
  ) {
    return createElement(documentOf(this), tag, withParent(info, this), callback);
  },
  createDiv(this: Node, info?: DomElementInfo | string, callback?: (el: HTMLDivElement) => void) {
    return createElement(documentOf(this), 'div', withParent(info, this), callback);
  },
  createSpan(this: Node, info?: DomElementInfo | string, callback?: (el: HTMLSpanElement) => void) {
    return createElement(documentOf(this), 'span', withParent(info, this), callback);
  },
  createSvg<K extends keyof SVGElementTagNameMap>(
    this: Node,
    tag: K,
    info?: SvgElementInfo | string,
    callback?: (el: SVGElementTagNameMap[K]) => void,
  ) {
    return createSvgElement(documentOf(this), tag, withParent(info, this), callback);
  },
};

function withParent<T extends DomElementInfo | SvgElementInfo>(
  info: T | string | undefined,
  parent: Node,
): T {
  const options = (typeof info === 'string' ? { cls: info } : (info ?? {})) as T;
  return { ...options, parent };
}

const nodeGetters = {
  doc(this: Node) {
    return documentOf(this);
  },
  win(this: Node) {
    return documentOf(this).defaultView;
  },
  constructorWin(this: Node) {
    return documentOf(this).defaultView;
  },
};

/** `Event.constructorWin` und die Helfer an `UIEvent` (`obsidian.d.ts` ab 1.16). */
const eventGetters = {
  constructorWin(this: Event) {
    return windowOfEvent(this);
  },
};

const uiEventGetters = {
  targetNode(this: UIEvent) {
    return asNode(this.target);
  },
  win(this: UIEvent) {
    return windowOfEvent(this);
  },
  doc(this: UIEvent) {
    return windowOfEvent(this).document;
  },
};

const uiEventMethods = {
  instanceOf(this: UIEvent, type: abstract new (...args: never[]) => unknown): boolean {
    if (this instanceof type) return true;
    const win = windowOfEvent(this) as unknown as Record<string, unknown>;
    const local = win[type.name];
    return typeof local === 'function' && this instanceof (local as typeof type);
  },
};

/** Ob `target` ein Knoten ist; über `nodeType`, damit auch Knoten aus Popout-Fenstern zählen. */
function asNode(target: EventTarget | null): Node | null {
  return target && 'nodeType' in target ? (target as Node) : null;
}

function windowOfEvent(event: Event): Window {
  const view = (event as Partial<UIEvent>).view;
  if (view) return view;
  const node = asNode(event.target);
  return (node ? documentOf(node).defaultView : null) ?? window;
}

const elementMethods = {
  getText(this: Element) {
    return this.textContent ?? '';
  },
  setText(this: Element, val: string | DocumentFragment) {
    setContent(this, val);
  },
  addClass(this: Element, ...classes: string[]) {
    this.classList.add(...splitClasses(classes));
  },
  addClasses(this: Element, classes: string[]) {
    this.classList.add(...splitClasses(classes));
  },
  removeClass(this: Element, ...classes: string[]) {
    this.classList.remove(...splitClasses(classes));
  },
  removeClasses(this: Element, classes: string[]) {
    this.classList.remove(...splitClasses(classes));
  },
  toggleClass(this: Element, classes: string | string[], value: boolean) {
    for (const cls of splitClasses(classes)) this.classList.toggle(cls, value);
  },
  hasClass(this: Element, cls: string) {
    return this.classList.contains(cls);
  },
  setAttr(this: Element, name: string, value: string | number | boolean | null) {
    setAttribute(this, name, value);
  },
  setAttrs(this: Element, attrs: Record<string, string | number | boolean | null>) {
    for (const [name, value] of Object.entries(attrs)) setAttribute(this, name, value);
  },
  getAttr(this: Element, name: string) {
    return this.getAttribute(name);
  },
  matchParent(this: Element, selector: string, lastParent?: Element): Element | null {
    let current: Element | null = this;
    while (current) {
      if (current.matches(selector)) return current;
      if (current === lastParent) return null;
      current = current.parentElement;
    }
    return null;
  },
  getCssPropertyValue(this: Element, property: string, pseudoElement?: string) {
    const win = documentOf(this).defaultView;
    return win?.getComputedStyle(this, pseudoElement).getPropertyValue(property) ?? '';
  },
  isActiveElement(this: Element) {
    return documentOf(this).activeElement === this;
  },
  find(this: Element, selector: string) {
    return this.querySelector(selector);
  },
  findAll(this: Element, selector: string) {
    return [...this.querySelectorAll(selector)];
  },
  findAllSelf(this: Element, selector: string) {
    const matches = [...this.querySelectorAll(selector)];
    return this.matches(selector) ? [this, ...matches] : matches;
  },
};

const cssMethods = {
  setCssStyles(this: ElementCSSInlineStyle, styles: Partial<CSSStyleDeclaration>) {
    Object.assign(this.style, styles);
  },
  setCssProps(this: ElementCSSInlineStyle, props: Record<string, string>) {
    for (const [name, value] of Object.entries(props)) this.style.setProperty(name, value);
  },
};

/** Rückrufe von `onWindowMigrated` je Element; die Elemente schwach gehalten. */
const migrationListeners = new WeakMap<HTMLElement, Set<(win: Window) => unknown>>();
const migrationElements = new Set<WeakRef<HTMLElement>>();

/**
 * Meldet allen Elementen unter `root`, die `onWindowMigrated` angemeldet haben, dass sie jetzt in
 * `win` hängen. Der View-Host ruft das, wenn ein Tab in ein anderes Fenster wandert.
 */
export function notifyWindowMigrated(root: Node, win: Window): void {
  for (const ref of [...migrationElements]) {
    const el = ref.deref();
    if (!el) {
      migrationElements.delete(ref);
      continue;
    }
    if (!root.contains(el)) continue;
    for (const listener of [...(migrationListeners.get(el) ?? [])]) {
      try {
        listener(win);
      } catch (error) {
        console.error('Fehler in einem Rückruf von onWindowMigrated:', error);
      }
    }
  }
}

const htmlElementMethods = {
  ...cssMethods,
  onWindowMigrated(this: HTMLElement, listener: (win: Window) => unknown): () => void {
    let listeners = migrationListeners.get(this);
    if (!listeners) {
      listeners = new Set();
      migrationListeners.set(this, listeners);
      migrationElements.add(new WeakRef(this));
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  onNodeInserted(this: HTMLElement, listener: () => unknown, once?: boolean): () => void {
    return onNodeInserted(this, listener, once);
  },
  show(this: HTMLElement) {
    this.style.removeProperty('display');
  },
  hide(this: HTMLElement) {
    this.style.display = 'none';
  },
  toggle(this: HTMLElement, show: boolean) {
    if (show) {
      this.style.removeProperty('display');
    } else {
      this.style.display = 'none';
    }
  },
  toggleVisibility(this: HTMLElement, visible: boolean) {
    this.style.visibility = visible ? '' : 'hidden';
  },
  isShown(this: HTMLElement) {
    return this.isConnected && this.style.display !== 'none';
  },
  onClickEvent(
    this: HTMLElement,
    listener: (this: HTMLElement, ev: MouseEvent) => unknown,
    options?: boolean | AddEventListenerOptions,
  ) {
    // Mittlere Maustaste löst kein `click` aus, deshalb zusätzlich `auxclick`.
    this.addEventListener('click', listener, options);
    this.addEventListener('auxclick', listener, options);
  },
  trigger(this: HTMLElement, eventType: string) {
    this.dispatchEvent(new (documentOf(this).defaultView ?? globalThis).Event(eventType));
  },
  on: delegateOn,
  off: delegateOff,
};

const htmlElementGetters = {
  innerWidth(this: HTMLElement) {
    const style = documentOf(this).defaultView?.getComputedStyle(this);
    const padding = parseFloat(style?.paddingLeft ?? '0') + parseFloat(style?.paddingRight ?? '0');
    return this.clientWidth - (padding || 0);
  },
  innerHeight(this: HTMLElement) {
    const style = documentOf(this).defaultView?.getComputedStyle(this);
    const padding = parseFloat(style?.paddingTop ?? '0') + parseFloat(style?.paddingBottom ?? '0');
    return this.clientHeight - (padding || 0);
  },
};

const fragmentMethods = {
  find(this: DocumentFragment, selector: string) {
    return this.querySelector(selector);
  },
  findAll(this: DocumentFragment, selector: string) {
    return [...this.querySelectorAll(selector)];
  },
};

interface DelegatedListener {
  readonly type: string;
  readonly selector: string;
  readonly listener: Function;
  readonly options: boolean | AddEventListenerOptions | undefined;
  readonly callback: EventListener;
}

const delegated = new WeakMap<EventTarget, DelegatedListener[]>();

/** Event-Delegation: `listener` läuft nur, wenn das Ziel `selector` trifft. */
function delegateOn(
  this: HTMLElement | Document,
  type: string,
  selector: string,
  listener: (this: unknown, ev: Event, delegateTarget: HTMLElement) => unknown,
  options?: boolean | AddEventListenerOptions,
): void {
  const root = this;
  const callback: EventListener = (event) => {
    const target = event.target as Element | null;
    const match = target?.closest?.(selector) as HTMLElement | null | undefined;
    if (match && (root === match || root.contains(match))) listener.call(root, event, match);
  };
  const list = delegated.get(root) ?? [];
  list.push({ type, selector, listener, options, callback });
  delegated.set(root, list);
  root.addEventListener(type, callback, options);
}

function delegateOff(
  this: HTMLElement | Document,
  type: string,
  selector: string,
  listener: Function,
  options?: boolean | AddEventListenerOptions,
): void {
  const list = delegated.get(this) ?? [];
  const index = list.findIndex(
    (entry) => entry.type === type && entry.selector === selector && entry.listener === listener,
  );
  if (index < 0) return;
  const [entry] = list.splice(index, 1);
  if (entry) this.removeEventListener(type, entry.callback, options ?? entry.options);
}

const arrayMethods = {
  first<T>(this: T[]) {
    return this[0];
  },
  last<T>(this: T[]) {
    return this[this.length - 1];
  },
  contains<T>(this: T[], target: T) {
    return this.includes(target);
  },
  remove<T>(this: T[], target: T) {
    for (let index = this.indexOf(target); index >= 0; index = this.indexOf(target)) {
      this.splice(index, 1);
    }
  },
  shuffle<T>(this: T[]) {
    for (let i = this.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this[i], this[j]] = [this[j] as T, this[i] as T];
    }
    return this;
  },
  unique<T>(this: T[]) {
    return [...new Set(this)];
  },
};

const stringMethods = {
  contains(this: string, target: string) {
    return this.includes(target);
  },
  format(this: string, ...args: string[]) {
    return this.replace(/\{(\d+)\}/g, (match, index: string) => args[Number(index)] ?? match);
  },
};

const objectMethods = {
  isEmpty(object: Record<string, unknown>) {
    for (const key in object) if (Object.hasOwn(object, key)) return false;
    return true;
  },
  each<T>(
    object: Record<string, T>,
    callback: (value: T, key?: string) => boolean | void,
    context?: unknown,
  ) {
    for (const key in object) {
      if (!Object.hasOwn(object, key)) continue;
      if (callback.call(context, object[key] as T, key) === false) return false;
    }
    return true;
  },
};
