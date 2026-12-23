import {
  BasesError,
  BasesFile,
  BasesHtml,
  BasesIcon,
  BasesImage,
  BasesLink,
  BasesTag,
  BasesUrl,
  isList,
  resolveLink,
  valueToText,
  type BasesEnvironment,
  type BasesValue,
} from '@mycel/core/bases';
import type { VaultFile } from '@mycel/core';
import { sanitizeToFragment } from '@mycel/markdown';
import { t } from '@mycel/i18n';
import type { IconRegistry } from '../icons/icon-registry';

export interface CellContext {
  readonly env: BasesEnvironment;
  readonly icons: IconRegistry | undefined;
}

/**
 * Adressen, die als Verweis erscheinen dürfen. Andere Schemata bleiben Text: Der Renderer hat
 * Node-Zugriff, und eine `.base`-Datei kann aus einem fremden Vault stammen (Bauplan 6.4).
 */
const SAFE_URL = /^(?:https?|mailto):/i;
const WEB_URL = /^https?:/i;

function span(document: Document, className: string, text = ''): HTMLElement {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

/** Beginnt wie eine Adresse mit Schema, etwa `javascript:`. */
const HAS_SCHEME = /^\s*[a-z][a-z0-9+.-]*:/i;

/** Verweis auf eine Datei des Vaults; Klick und Vorschau übernimmt der Markdown-Renderer. */
export function fileLink(document: Document, target: string, text: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'internal-link';
  link.dataset['href'] = target;
  // Das Ziel steht für Klick und Vorschau in `data-href`. Als `href` darf es nie ein Schema
  // tragen: `link("javascript:…")` soll auch bei Mittelklick nichts ausführen (Bauplan 6.4).
  link.setAttribute('href', HAS_SCHEME.test(target) ? '#' : target);
  link.textContent = text;
  return link;
}

/** Anzeigename einer Datei: Notizen ohne `.md`. */
export function fileTitle(file: VaultFile): string {
  return file.extension.toLowerCase() === 'md' ? file.basename : file.name;
}

/** Zeigt einen Wert in einer Zelle als DOM (Bauplan 5, P5). */
export function renderValue(parent: HTMLElement, value: BasesValue, context: CellContext): void {
  const document = parent.ownerDocument;
  const { env } = context;
  if (value === null) return;
  if (typeof value === 'boolean') {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = value;
    box.disabled = true;
    box.setAttribute('aria-label', value ? t('bases.yes') : t('bases.no'));
    parent.append(box);
    return;
  }
  if (isList(value)) {
    const list = span(document, 'bases-list');
    for (const item of value) {
      const pill = span(document, 'bases-list-item');
      renderValue(pill, item, context);
      list.append(pill);
    }
    parent.append(list);
    return;
  }
  if (value instanceof BasesFile) {
    parent.append(fileLink(document, value.file.path, fileTitle(value.file)));
    return;
  }
  if (value instanceof BasesLink) {
    const file = resolveLink(value, env);
    // Das Ziel gilt von der Notiz aus, in der der Link steht, nicht von der Base aus.
    const subpath = value.target.includes('#') ? value.target.slice(value.target.indexOf('#')) : '';
    const target = file ? `${file.path}${subpath}` : value.target;
    const text =
      value.display === null ? (file ? fileTitle(file) : value.target) : valueToText(value, env);
    const link = fileLink(document, target, text);
    link.classList.toggle('is-unresolved', !file);
    if (value.display instanceof BasesIcon) {
      link.replaceChildren();
      renderValue(link, value.display, context);
      link.setAttribute('aria-label', file ? fileTitle(file) : value.target);
    }
    parent.append(link);
    return;
  }
  if (value instanceof BasesUrl) {
    const text = valueToText(value, env);
    if (!SAFE_URL.test(value.url)) {
      parent.append(text);
      return;
    }
    const link = document.createElement('a');
    link.className = 'external-link';
    link.href = value.url;
    link.target = '_blank';
    link.rel = 'noopener nofollow';
    link.textContent = text;
    parent.append(link);
    return;
  }
  if (value instanceof BasesTag) {
    const link = document.createElement('a');
    link.className = 'tag';
    link.setAttribute('href', `#${value.name}`);
    link.textContent = `#${value.name}`;
    parent.append(link);
    return;
  }
  if (value instanceof BasesImage) {
    if (typeof value.source === 'string' && WEB_URL.test(value.source)) {
      const image = document.createElement('img');
      image.className = 'bases-image';
      image.src = value.source;
      image.alt = '';
      image.loading = 'lazy';
      parent.append(image);
    } else if (typeof value.source === 'string') {
      parent.append(value.source);
    } else {
      parent.append(fileLink(document, value.source.path, value.source.name));
    }
    return;
  }
  if (value instanceof BasesIcon) {
    const svg = context.icons?.createElement(document, value.name, { placeholder: true });
    parent.append(svg ?? value.name);
    return;
  }
  if (value instanceof BasesHtml) {
    parent.append(sanitizeToFragment(value.html, document));
    return;
  }
  if (value instanceof BasesError) {
    const error = span(document, 'bases-cell-error', t('bases.error'));
    error.title = value.message;
    error.setAttribute('aria-label', t('bases.errorNamed', { reason: value.message }));
    parent.append(error);
    return;
  }
  parent.append(valueToText(value, env));
}
