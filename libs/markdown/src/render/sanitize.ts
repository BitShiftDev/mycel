import { t } from '@mycel/i18n';
import createPurifier, { type Config, type DOMPurify, type WindowLike } from 'dompurify';

/** Je Fenster ein Sanitizer: Popouts haben ein eigenes Dokument (Bauplan 5, P1). */
const purifiers = new WeakMap<Window, DOMPurify>();

/**
 * HTML aus Notizen darf Struktur und Formatierung mitbringen, aber keine Skripte, Formulare oder
 * globalen Stylesheets. `iframe` bleibt vorerst gesperrt (Standard von DOMPurify).
 */
const CONFIG: Config & { RETURN_DOM_FRAGMENT: true } = {
  RETURN_DOM_FRAGMENT: true,
  ADD_ATTR: ['target'],
  FORBID_TAGS: ['style', 'form'],
};

function purifierFor(window: Window): DOMPurify {
  let purifier = purifiers.get(window);
  if (purifier) return purifier;
  // Ein Browserfenster hat alles, was DOMPurify braucht; die Typen von TypeScript zeigen es nur nicht.
  purifier = createPurifier(window as unknown as WindowLike);
  purifier.addHook('uponSanitizeAttribute', (node, data) => {
    // Einbettungen tragen ihr Ziel in `src` wie in der Leseansicht, die Plugins kennen. Am `span`
    // lädt `src` nichts; die Prüfung auf URL-Schemata würde Ziele mit Doppelpunkt verwerfen.
    if (data.attrName === 'src' && node.nodeName === 'SPAN') data.forceKeepAttr = true;
  });
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName !== 'A' || !node.hasAttribute('target')) return;
    // Nur neue Fenster, die der Main-Prozess an den Browser des Systems weitergibt.
    if (node.getAttribute('target') === '_blank') node.setAttribute('rel', 'noopener nofollow');
    else node.removeAttribute('target');
  });
  purifiers.set(window, purifier);
  return purifier;
}

/**
 * Wandelt erzeugtes HTML in DOM des Dokuments um und entfernt dabei alles Gefährliche. Rohes HTML
 * aus Notizen steht im selben Text, deshalb läuft alles durch den Sanitizer.
 */
export function sanitizeToFragment(html: string, document: Document): DocumentFragment {
  const window = document.defaultView;
  if (!window) throw new Error(t('internalErrors.documentWithoutWindow'));
  const fragment = purifierFor(window).sanitize(html, CONFIG);
  return fragment.ownerDocument === document ? fragment : document.importNode(fragment, true);
}

/**
 * Wie `sanitizeToFragment`, aber als Text. Das Ergebnis hängt an keinem Dokument, deshalb lädt der
 * Browser keine Bilder daraus, bevor der Aufrufer sie aussortiert hat.
 */
export function sanitizeToHtml(html: string, document: Document): string {
  const window = document.defaultView;
  if (!window) throw new Error(t('internalErrors.documentWithoutWindow'));
  const { ADD_ATTR, FORBID_TAGS } = CONFIG;
  return purifierFor(window).sanitize(html, { ADD_ATTR, FORBID_TAGS });
}

/**
 * Zweite Schranke für erzeugte Diagramme: Mermaid prüft selbst, aber der Renderer hat Node-Zugriff,
 * da darf kein Skript aus dem Quelltext einer Notiz durchrutschen. `<style>` bleibt, weil die
 * Regeln eines Diagramms auf seine ID begrenzt sind.
 */
export function sanitizeSvg(svg: string, document: Document): DocumentFragment {
  const window = document.defaultView;
  if (!window) throw new Error(t('internalErrors.documentWithoutWindow'));
  const fragment = purifierFor(window).sanitize(svg, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  return fragment.ownerDocument === document ? fragment : document.importNode(fragment, true);
}

/** Maskiert Text für HTML-Inhalt und Attributwerte. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
