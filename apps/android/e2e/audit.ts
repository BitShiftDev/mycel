import { test, type Page } from '@playwright/test';
import axe from 'axe-core';

/** Ein Fehler der Oberfläche, so beschrieben, dass man ihn ohne Bild findet. */
export interface Finding {
  readonly rule: Rule;
  /** Kurzer CSS-Weg zum Element. */
  readonly where: string;
  readonly detail: string;
}

export type Rule =
  | 'am Rand abgeschnitten'
  | 'Seite scrollt quer'
  | 'App lässt sich verschieben'
  | 'Text klebt am Rand'
  | 'Text überlappt'
  | 'Text abgeschnitten'
  | 'Text kaum zu lesen'
  | 'Text ragt aus dem Knopf'
  | 'Wort zerbrochen'
  | 'Schrift zu klein'
  | 'Kontrast zu schwach'
  | 'Knopf verdeckt'
  | 'Knopf zu klein'
  | 'Knopf ohne Namen'
  | 'Knopf leer'
  | 'Bild kaputt'
  | 'Bild verzerrt'
  | 'Text kaputt'
  | 'Ansicht leer';

/** Sammelt die Fehler eines Laufs und nennt jeden nur einmal, mit allen Ansichten, die ihn zeigen. */
export class Report {
  private readonly found = new Map<string, { details: Set<string>; views: Set<string> }>();

  constructor(private readonly page: Page) {}

  async check(view: string): Promise<void> {
    const findings = await audit(this.page);
    let isNew = false;
    for (const { rule, where, detail } of findings) {
      const key = `${rule} | ${where}`;
      let entry = this.found.get(key);
      if (!entry) this.found.set(key, (entry = { details: new Set(), views: new Set() }));
      isNew ||= entry.details.size === 0;
      entry.details.add(detail);
      entry.views.add(view);
    }
    // Ein Bild gibt es nur zu dem, was neu auffällt.
    if (!isNew) return;
    const name = `${view.replace(/[^\p{L}\d]+/gu, '-')}.png`;
    await this.page.screenshot({ path: test.info().outputPath(name), scale: 'css' });
  }

  /** Eine Zeile je Fehler: Regel, Element, Beispiele, Ansichten. */
  get lines(): string[] {
    const some = (values: ReadonlySet<string>) => {
      const rest = values.size > 3 ? ` und ${values.size - 3} weitere` : '';
      return [...values].slice(0, 3).join('; ') + rest;
    };
    return [...this.found].map(
      ([key, { details, views }]) => `${key} | ${some(details)} | in ${some(views)}`,
    );
  }
}

/**
 * Prüft, was gerade auf dem Bildschirm steht, gegen feste Regeln. Liegt etwas darüber (Dialog, Menü,
 * Schublade), gelten sie nur dafür. So findet ein Lauf Fehler, ohne dass jemand Bilder ansieht.
 */
export async function audit(page: Page): Promise<Finding[]> {
  await settle(page);
  const findings = await page.evaluate(inspect);
  await page.evaluate(axe.source);
  return [...findings, ...(await page.evaluate(contrast))];
}

/** Wartet, bis nichts mehr einblendet oder rutscht. Endlose Animationen wie Spinner zählen nicht. */
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(150);
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
    const done = Promise.allSettled(finite.map((animation) => animation.finished));
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 1500))]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** Läuft in der Seite und darf deshalb nichts von außen verwenden. */
function inspect(): Finding[] {
  /** Kleinste Kante einer Tippfläche; `touch.css` nennt 40 px, ein Pixel geht beim Runden verloren. */
  const TOUCH = 39;
  const FONT = 11.9;
  /** Was man mit dem Finger in jede Richtung verschiebt. */
  const FREE = '.canvas, .canvas-wrapper, .mycel-map, .graph-view, .pdf-container';
  /** Was quer scrollen darf, auch wenn es so breit ist wie der Bildschirm. */
  const WIDE =
    '.mycel-calendar-scroll, .mycel-calendar-sources, [class*="bases"], .mycel-format-toolbar, .cm-table-widget, .workspace-tab-header-container-inner, .mycel-search-field-filters';
  /** Text, den jemand geschrieben hat: Er bricht um, wie er will, und seine Links sind Text. */
  const PROSE = '.cm-content, .markdown-rendered, .mycel-recovery-text, .mycel-conflicts-change';
  /** Formeln setzt MathJax, die leeren Bilder braucht CodeMirror, der Knopf gehört zur Zeichenfläche. */
  const FOREIGN = 'mjx-container *, .cm-widgetBuffer, button[title^="select to enable"]';
  const TAPPABLE =
    'button, select, input:not([type="hidden"]), textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"], .clickable-icon, .menu-item, .tree-item-self.is-clickable, .suggestion-item, .checkbox-container';

  const findings: Finding[] = [];
  const add = (rule: Rule, el: Element, detail = '') =>
    findings.push({ rule, where: pathTo(el), detail });

  /** Zwei Ebenen reichen, um die Stelle im Quelltext zu finden. */
  function pathTo(el: Element): string {
    const name = (node: Element) => {
      const classes = [...node.classList].filter((item) => !/^(ng-|is-)/.test(item)).slice(0, 3);
      return [node.localName, ...classes].join('.');
    };
    const parent = el.parentElement?.closest('[class]');
    return parent ? `${name(parent)} > ${name(el)}` : name(el);
  }
  const quote = (text: string) => `„${text.length > 50 ? `${text.slice(0, 50)}…` : text}“`;
  const labelOf = (el: Element) =>
    quote(
      (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ') ||
        (el.getAttribute('title') ?? ''),
    );
  const isShown = (el: Element) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    !el.closest('[inert]');
  const scrollsX = (el: Element) => /auto|scroll/.test(getComputedStyle(el).overflowX);
  const parents = (el: Element | null): Element[] => (el ? [el, ...parents(el.parentElement)] : []);
  const isPage = (el: Element) => el.clientWidth >= innerWidth - 2 && !el.matches(WIDE);
  /** Liegt in etwas, das man für sich quer scrollt, etwa einer Tabelle. */
  const isInScroller = (el: Element) =>
    parents(el.parentElement).some(
      (box) => scrollsX(box) && !isPage(box) && box.scrollWidth > box.clientWidth,
    );

  /** Nur für Vorleseprogramme da, auf einen Pixel gestutzt. */
  const isForReaders = (el: Element) =>
    parents(el).some((box) => {
      const { width, height } = box.getBoundingClientRect();
      const style = getComputedStyle(box);
      return width <= 1 && height <= 1 && (style.overflow !== 'visible' || style.clip !== 'auto');
    });

  const overlays = [
    ...document.querySelectorAll(
      '.modal-container, .menu, .suggestion-container, .hover-popover, .mycel-image-viewer',
    ),
  ].filter(isShown);
  const drawer = document.querySelector('.mycel-drawer-backdrop')
    ? document.querySelector(
        '.workspace > :is(.mod-left-split, .mod-right-split):not(.is-sidedock-collapsed)',
      )
    : null;
  const root = overlays.at(-1) ?? drawer ?? document.body;
  const elements = [...root.querySelectorAll('*')].filter(
    (el) =>
      isShown(el) && !el.parentElement?.closest('svg') && !el.matches(FOREIGN) && !isForReaders(el),
  );

  // --- Ränder ---------------------------------------------------------------------------------

  const cut = elements.filter((el) => {
    const { left, right, width } = el.getBoundingClientRect();
    return (
      width > 0 &&
      (right > innerWidth + 1 || left < -1) &&
      !el.closest(FREE) &&
      !isInScroller(el) &&
      // Endet auf „…“; was davon zu lesen ist, prüfen die Regeln für Text.
      !isClipped(el.parentElement!)
    );
  });
  for (const el of cut) {
    // Das äußerste Element nennt die Ursache, alles darin folgt nur.
    if (cut.includes(el.parentElement!)) continue;
    const { left, right } = el.getBoundingClientRect();
    const over = Math.round(Math.max(right - innerWidth, -left));
    add('am Rand abgeschnitten', el, `${over} px, ${labelOf(el)}`);
  }
  for (const el of [document.documentElement, ...elements]) {
    const over = el.scrollWidth - el.clientWidth;
    if (over > 1 && isPage(el) && !el.closest(FREE) && (scrollsX(el) || el === elements[0])) {
      add('Seite scrollt quer', el, `${over} px`);
    }
  }

  // Nur Bereiche der App scrollen, nie die App als Ganzes.
  const page = document.documentElement;
  if (document.querySelector('.app-container')) {
    const down = page.scrollHeight - page.clientHeight;
    const across = page.scrollWidth - page.clientWidth;
    if (down > 1 || across > 1) {
      add('App lässt sich verschieben', page, `${across} px quer, ${down} px nach unten`);
    }
  }

  // --- Texte ----------------------------------------------------------------------------------

  interface Piece {
    readonly node: Text;
    readonly el: Element;
    readonly text: string;
    readonly rect: DOMRect;
  }
  const pieces: Piece[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const el = node.parentElement!;
    const text = node.data.trim();
    if (
      !text ||
      el.matches(`script, style, option, ${FOREIGN}`) ||
      !isShown(el) ||
      isForReaders(el)
    )
      continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    if (rects.length === 0 || el.closest(FREE)) continue;
    const style = getComputedStyle(el);
    const isProse = el.closest(PROSE) !== null;

    if (/\bundefined\b|\[object |\bNaN\b|\bnull\b|^[a-z]+(\.[a-z][a-zA-Z]+)+$/.test(text)) {
      if (!isProse) add('Text kaputt', el, quote(text));
    }
    if (Number.parseFloat(style.fontSize) < FONT && !el.closest('svg, sup, sub')) {
      add('Schrift zu klein', el, `${style.fontSize}, ${quote(text)}`);
    }

    const button = el.closest('button, .menu-item, .mycel-phone-bar-button');
    if (button) {
      const box = button.getBoundingClientRect();
      const over = Math.max(
        ...rects.map((rect) =>
          Math.max(box.top - rect.top, rect.bottom - box.bottom, rect.right - box.right),
        ),
      );
      if (over > 3 && !isClipped(el)) add('Text ragt aus dem Knopf', el, quote(text));
    }

    if (!isProse && !el.closest('table, pre, code')) {
      for (const match of node.data.matchAll(/[^\s\u200b-]+/gu)) {
        // Lange Wörter und Pfade dürfen mit Trennstrich umbrechen, kurze nie.
        if (match[0].length > 8 && style.hyphens === 'auto') continue;
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (lines.size > 1) add('Wort zerbrochen', el, quote(match[0]));
      }
    }

    clipping(el, text, rects);
    for (const rect of rects) {
      const seen = visiblePart(el, rect);
      if (seen.width > 0 && seen.height > 0) pieces.push({ node, el, text, rect: seen });
    }

    const line = rects[0]!;
    if (line.left >= -1 && line.left < 4 && !isInScroller(el) && !isProse) {
      add('Text klebt am Rand', el, quote(text));
    }
  }

  /** Der Teil, den kein Vorfahr abschneidet. */
  function visiblePart(el: Element, rect: DOMRect): DOMRect {
    let { left, right, top, bottom } = rect;
    for (const box of parents(el)) {
      const { overflowX, overflowY, position } = getComputedStyle(box);
      const area = box.getBoundingClientRect();
      if (overflowX !== 'visible') {
        left = Math.max(left, area.left);
        right = Math.min(right, area.right);
      }
      if (overflowY !== 'visible') {
        top = Math.max(top, area.top);
        bottom = Math.min(bottom, area.bottom);
      }
      if (position === 'fixed') break;
    }
    return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  }

  function isClipped(el: Element): boolean {
    return parents(el).some((box) => {
      const style = getComputedStyle(box);
      return style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none';
    });
  }

  /** Sucht den Vorfahren, der diesen Text beschneidet, ohne dass man ihn freischieben kann. */
  function clipping(el: Element, text: string, rects: readonly DOMRect[]): void {
    for (const box of parents(el)) {
      const style = getComputedStyle(box);
      if (style.position === 'fixed') return;
      if (/auto|scroll/.test(`${style.overflowX} ${style.overflowY}`)) return;
      if (!/hidden|clip/.test(`${style.overflowX} ${style.overflowY}`)) continue;
      const area = box.getBoundingClientRect();
      const bottom = Math.max(...rects.map((rect) => rect.bottom)) - area.bottom;
      const top = area.top - Math.min(...rects.map((rect) => rect.top));
      const right = Math.max(...rects.map((rect) => rect.right)) - area.right;
      const line = rects[0]!.height;
      if (/hidden|clip/.test(style.overflowY) && style.webkitLineClamp === 'none') {
        if (Math.max(top, bottom) > line * 0.3) {
          add('Text abgeschnitten', el, `oben oder unten, ${quote(text)}`);
          return;
        }
      }
      if (/hidden|clip/.test(style.overflowX) && right > 2) {
        const seen = area.right - rects[0]!.left;
        const whole = rects[0]!.width;
        if (style.textOverflow !== 'ellipsis') {
          add('Text abgeschnitten', el, `rechts ohne „…“, ${quote(text)}`);
        } else if (seen < 48 && seen < whole * 0.5 && box.textContent?.trim().startsWith(text)) {
          add('Text kaum zu lesen', el, `nur ${Math.round(seen)} px von ${quote(text)}`);
        }
        return;
      }
    }
  }

  for (const [index, a] of pieces.entries()) {
    if (a.el.closest('table, svg')) continue;
    for (const b of pieces.slice(index + 1)) {
      if (a.node === b.node || b.el.closest('table, svg')) continue;
      if (a.el.closest('.notice') !== b.el.closest('.notice')) continue;
      const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (width <= 2 || height <= 6) continue;
      // Beim Scrollen läuft Text unter festen Leisten durch; dort ist er nicht zu sehen.
      if (isCovered(a) || isCovered(b)) continue;
      add('Text überlappt', a.el, `${quote(a.text)} und ${quote(b.text)}`);
    }
  }
  function isCovered({ el, rect }: Piece): boolean {
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return true;
    const stack = document.elementsFromPoint(x, y);
    const own = stack.findIndex((item) => item === el || el.contains(item));
    if (own === -1) return getComputedStyle(el).pointerEvents !== 'none';
    return stack.slice(0, own).some((item) => {
      const style = getComputedStyle(item);
      return !item.contains(el) && !/, 0\)$|transparent/.test(style.backgroundColor);
    });
  }

  // --- Knöpfe ---------------------------------------------------------------------------------

  // Meldungen verschwinden von selbst; was sie solange verdecken, ist kein Fehler.
  const overNotices = new CSSStyleSheet();
  overNotices.replaceSync(
    '.notice-container, .notice-container * { pointer-events: none !important }',
  );
  document.adoptedStyleSheets.push(overNotices);
  for (const el of elements) if (!el.closest('.notice-container')) checkButton(el);
  document.adoptedStyleSheets.pop();
  for (const el of elements) if (el.closest('.notice-container')) checkButton(el);

  function checkButton(el: Element): void {
    if (!el.matches(TAPPABLE) || el.closest(FREE) || el.matches(':disabled')) return;
    // Rein zur Ansicht; der Finger trifft, was dahinter liegt.
    if (getComputedStyle(el).pointerEvents === 'none') return;
    if (el.getBoundingClientRect().width === 0) return;
    const label = el.closest('label');
    const target = label && el.matches('input') ? label : el;
    const name = labelOf(el);
    const isField = el.matches('input, select, textarea, .checkbox-container');
    if (!isField) {
      if (name === '„“') add('Knopf ohne Namen', el);
      if (isBlank(el)) add('Knopf leer', el, name);
    }

    const scrolled = parents(el).map((item) => [item, item.scrollTop, item.scrollLeft] as const);
    let size = measure(el, target);
    if (typeof size === 'string' || Math.min(...size) < TOUCH) {
      // Unter einer Leiste oder halb aus dem Bild ist in Ordnung, solange man es herausscrollen kann.
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      size = measure(el, target);
      for (const [item, scrollTop, scrollLeft] of scrolled) {
        if (item.scrollTop !== scrollTop) item.scrollTop = scrollTop;
        if (item.scrollLeft !== scrollLeft) item.scrollLeft = scrollLeft;
      }
    }
    if (typeof size === 'string') {
      add('Knopf verdeckt', el, `${name} von ${size}`);
    } else if (Math.min(...size) < TOUCH && !el.closest(PROSE) && (isField || !isInText(el))) {
      add('Knopf zu klein', el, `${size.join(' × ')} px, ${name}`);
    }
  }

  /** Weder Text noch Bild noch Farbe. */
  function isBlank(el: Element): boolean {
    if (el.textContent?.trim() || el.children.length > 0) return false;
    return [undefined, '::before', '::after'].every((pseudo) => {
      const style = getComputedStyle(el, pseudo);
      if (pseudo && style.content === 'none') return true;
      return (
        style.backgroundImage === 'none' &&
        style.maskImage === 'none' &&
        /^(none|normal|"")$/.test(style.content) &&
        /, 0\)$|transparent/.test(style.backgroundColor)
      );
    });
  }

  /**
   * Breite und Höhe der Tippfläche, oder was sie verdeckt. Gemessen wird Punkt für Punkt, denn ein
   * `::before` macht sie größer, als der Knopf aussieht.
   */
  function measure(el: Element, target: Element): [number, number] | string {
    const box = el.getBoundingClientRect();
    const y = box.top + box.height / 2;
    // Auf einem Feld darf ein Link liegen, solange daneben genug frei bleibt.
    const spots = [0.5, 0.25, 0.75, 1 - 20 / box.width].map((part) => box.left + box.width * part);
    const x = spots.find((spot) => target.contains(document.elementFromPoint(spot, y)));
    if (x === undefined) {
      const top = document.elementFromPoint(spots[0]!, y);
      return top ? pathTo(top) : 'nichts, liegt außerhalb';
    }
    const reach = (dx: number, dy: number) => {
      let steps = 0;
      while (steps < 40) {
        const at = document.elementFromPoint(x + dx * (steps + 1), y + dy * (steps + 1));
        if (!at || !target.contains(at)) break;
        steps++;
      }
      return steps;
    };
    return [reach(1, 0) + reach(-1, 0) + 1, reach(0, 1) + reach(0, -1) + 1];
  }

  /** Ein Knopf mitten im Satz ist so hoch wie die Zeile. */
  function isInText(el: Element): boolean {
    return (
      getComputedStyle(el).display.startsWith('inline') &&
      [...el.parentElement!.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
      )
    );
  }

  // --- Bilder und Inhalt ----------------------------------------------------------------------

  for (const image of elements.filter((el) => el instanceof HTMLImageElement)) {
    const { width, height } = image.getBoundingClientRect();
    if (image.complete && image.naturalWidth === 0) {
      add('Bild kaputt', image, image.alt || image.src.slice(-60));
    } else if (image.naturalWidth && height && getComputedStyle(image).objectFit === 'fill') {
      const ratio = width / height / (image.naturalWidth / image.naturalHeight);
      if (Math.abs(ratio - 1) > 0.05) {
        add('Bild verzerrt', image, `${Math.round(width)} × ${Math.round(height)} px`);
      }
    }
  }

  const main = root === document.body ? document.querySelector('.workspace > .mod-root') : root;
  if (main) {
    const hasText = pieces.some(({ el }) => main.contains(el));
    if (!hasText && !main.querySelector('canvas, svg, img, input, .cm-content, iframe')) {
      add('Ansicht leer', main);
    }
  }
  return findings;
}

/** Kontrast nach WCAG AA misst axe-core, weil Deckkraft und Verläufe darunter liegen können. */
async function contrast(): Promise<Finding[]> {
  const scope = globalThis as unknown as { axe: typeof axe };
  const overlay = [...document.querySelectorAll('.modal-container, .menu')].at(-1);
  const result = await scope.axe.run(overlay ?? document.body, {
    runOnly: ['color-contrast'],
    resultTypes: ['violations'],
  });
  return result.violations.flatMap(({ nodes }) =>
    nodes.map((node) => {
      const data = node.any[0]?.data as Record<string, string> | undefined;
      const text = document.querySelector(String(node.target.at(-1)))?.textContent?.trim() ?? '';
      return {
        rule: 'Kontrast zu schwach' as const,
        where: String(node.target.at(-1)),
        detail: `${data?.['contrastRatio']} statt ${data?.['expectedContrastRatio']}, ${data?.['fgColor']} auf ${data?.['bgColor']}, „${text.slice(0, 40)}“`,
      };
    }),
  );
}
