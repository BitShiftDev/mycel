/**
 * Schlüssel in `localStorage` für das Aussehen des zuletzt offenen Vaults. Das Skript in
 * `index.html` liest es vor dem ersten Bild; der Aufbau ({@link RememberedLook}) gehört zu beiden.
 */
export const LOOK_STORAGE_KEY = 'mycel.look';

/** Am `<style>`, das ein Aussehen zeigt, bis der Vault offen ist; `index.html` setzt es beim Start. */
const LOOK_STYLE_ATTRIBUTE = 'data-mycel-look';
const LOOK_STYLE_SELECTOR = `style[${LOOK_STYLE_ATTRIBUTE}]`;

/**
 * Längstes CSS, das sich Mycel merkt. `localStorage` fasst rund fünf Millionen Zeichen, und die teilt
 * es sich mit den Plugins; Themes mit eingebetteten Schriften können so groß werden. Von ihnen
 * merkt sich Mycel nur die Variablen ({@link resolvedVariables}).
 */
const MAX_CSS_LENGTH = 1_000_000;
/** Längere Werte sind eingebettete Bilder, keine Farben. */
const MAX_VALUE_LENGTH = 500;

/** Das Aussehen eines Vaults, so weit es ohne dessen Dateien zu zeigen ist. */
export interface RememberedLook {
  /** `system`: Beim nächsten Start entscheidet das System neu zwischen hell und dunkel. */
  readonly mode: 'light' | 'dark' | 'system';
  /** Klassen am `body` je Farbschema. */
  readonly light: readonly string[];
  readonly dark: readonly string[];
  /** Variablen am `body`. */
  readonly properties: Readonly<Record<string, string>>;
  /** Theme oder Farbtheme, danach die Snippets. */
  readonly css: string;
}

/**
 * Die Variablen des `body` mit ihren geltenden Werten. Die Oberfläche färbt nur über sie, deshalb
 * reichen sie bis zum offenen Vault. Sie gelten nur für das Farbschema, das gerade zu sehen ist.
 */
function resolvedVariables({ body }: Document): string {
  const scheme = body.classList.contains('theme-dark') ? 'dark' : 'light';
  let css = '';
  // jsdom kennt `computedStyleMap` nicht.
  for (const [name, [value]] of body.computedStyleMap?.() ?? []) {
    const text = name.startsWith('--') ? String(value) : '';
    if (text && text.length <= MAX_VALUE_LENGTH) css += `${name}: ${text};\n`;
  }
  return `body.theme-${scheme} {\n${css}}`;
}

/** Merkt sich das Aussehen für den nächsten Start. */
export function rememberLook(document: Document, look: RememberedLook): void {
  const css = look.css.length > MAX_CSS_LENGTH ? resolvedVariables(document) : look.css;
  const json = JSON.stringify({ ...look, css });
  try {
    const storage = document.defaultView?.localStorage;
    if (storage && storage.getItem(LOOK_STORAGE_KEY) !== json) {
      storage.setItem(LOOK_STORAGE_KEY, json);
    }
  } catch (error) {
    // Dann beginnt der nächste Start im Standard-Theme; mehr ist nicht verloren.
    console.warn('Aussehen für den nächsten Start nicht gemerkt:', error);
  }
}

/** Zeigt `css` weiter, während ein Vault den anderen ablöst. */
export function showLook(document: Document, css: string): void {
  releaseRememberedLook(document);
  const el = document.createElement('style');
  el.setAttribute(LOOK_STYLE_ATTRIBUTE, '');
  el.textContent = css;
  document.head.append(el);
}

/** Ob gerade ein gemerktes Aussehen gilt, weil noch kein Vault offen ist. */
export function showsRememberedLook(document: Document): boolean {
  return document.head.querySelector(LOOK_STYLE_SELECTOR) !== null;
}

/** Nimmt das gemerkte CSS heraus, sobald das des Vaults steht. */
export function releaseRememberedLook(document: Document): void {
  document.head.querySelector(LOOK_STYLE_SELECTOR)?.remove();
}

/** Vergisst das Aussehen, etwa weil es den Vault dazu nicht mehr gibt. */
export function forgetLook(document: Document): void {
  releaseRememberedLook(document);
  try {
    document.defaultView?.localStorage.removeItem(LOOK_STORAGE_KEY);
  } catch {
    // Ein gesperrter Speicher hat auch nichts gemerkt.
  }
}
