import { type Disposable, toDisposable } from '../lifecycle/disposable';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Neutrales Platzhalter-Icon für Namen, die das eigene Set noch nicht kennt (Bauplan 8.1,
 * „Fehlende Namen“): gestricheltes Quadrat nach den Stilregeln in libs/icons/README.md.
 */
export const PLACEHOLDER_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 4"/></svg>';

/** Präfix, mit dem Plugins Icons teils ansprechen (`lucide-dice` statt `dice`). */
const ALIAS_PREFIX = 'lucide-';

/**
 * Registry der Icons: Name → SVG-Quelltext (Bauplan 8.1, Ablauf Schritt 5).
 *
 * Namen ohne Eintrag werden protokolliert; die Liste bestimmt, welches Icon-Paket als Nächstes
 * gezeichnet wird.
 */
export class IconRegistry {
  private readonly icons = new Map<string, string>();
  private readonly missing = new Set<string>();

  constructor(icons: Iterable<readonly [string, string]> = []) {
    for (const [name, svg] of icons) this.icons.set(name, svg);
  }

  /** Fügt ein Icon hinzu oder ersetzt es. `dispose()` entfernt es wieder. */
  add(name: string, svg: string): Disposable {
    this.icons.set(name, svg);
    return toDisposable(() => {
      if (this.icons.get(name) === svg) this.icons.delete(name);
    });
  }

  has(name: string): boolean {
    return this.resolveName(name) !== null;
  }

  /** SVG-Quelltext zum Namen oder `null`; fehlende Namen landen in {@link missingNames}. */
  get(name: string): string | null {
    const resolved = this.resolveName(name);
    if (resolved === null) {
      this.missing.add(name);
      return null;
    }
    return this.icons.get(resolved) ?? null;
  }

  names(): string[] {
    return [...this.icons.keys()];
  }

  /** Namen, die angefragt wurden, aber fehlen; Grundlage für das nächste Icon-Paket. */
  missingNames(): string[] {
    return [...this.missing].sort();
  }

  /**
   * Erzeugt ein `<svg>`-Element im angegebenen Dokument. Ohne Eintrag `null`, oder mit
   * `placeholder: true` das {@link PLACEHOLDER_ICON}.
   */
  createElement(
    document: Document,
    name: string,
    options: { placeholder?: boolean } = {},
  ): SVGSVGElement | null {
    const source = this.get(name) ?? (options.placeholder ? PLACEHOLDER_ICON : null);
    if (source === null) return null;
    const svg = parseSvg(document, source);
    // Plugins melden Knöpfe auch ohne Icon an; eine leere Klasse würfe.
    svg?.classList.add('svg-icon', ...name.split(/\s+/).filter(Boolean));
    return svg;
  }

  private resolveName(name: string): string | null {
    if (this.icons.has(name)) return name;
    if (name.startsWith(ALIAS_PREFIX)) {
      const alias = name.slice(ALIAS_PREFIX.length);
      if (this.icons.has(alias)) return alias;
    }
    return null;
  }
}

/** Parst SVG-Quelltext sicher: nur das `<svg>`-Element, ohne Skripte auszuführen. */
function parseSvg(document: Document, source: string): SVGSVGElement | null {
  const view = document.defaultView;
  if (!view) return null;
  const parsed = new view.DOMParser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg') return null;
  for (const script of root.querySelectorAll('script, foreignObject')) script.remove();
  return document.importNode(root, true) as unknown as SVGSVGElement;
}
