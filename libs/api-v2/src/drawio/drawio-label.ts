import { sanitizeToHtml } from '@mycel/markdown';
import type { DrawioCell } from './drawio-file';

/** Was in einer Beschriftung eine Adresse laden könnte. Eingebettete Bilder bleiben. */
const LOADING_ELEMENTS =
  'img:not([src^="data:image/"]), picture, source, video, audio, svg image, svg use, svg feImage';
const LOADING_STYLE = /url\(|image-set\(|\\/i;

/**
 * Beschriftungen kommen aus der Datei, und der Renderer hat Node-Zugriff: nur geprüftes HTML. Wie
 * bei Formen kommen Bilder nur aus der Datei selbst, nie aus dem Netz.
 */
export function safeLabel(cell: Pick<DrawioCell, 'label' | 'style'>, document: Document): string {
  if (cell.label === '') return '';
  // Ein Dokument ohne Fenster lädt nichts, auch nicht, solange noch aussortiert wird.
  const holder = document.implementation.createHTMLDocument().body;
  if (cell.style.get('html') !== '1') {
    holder.textContent = cell.label;
    return holder.innerHTML.replace(/\n/g, '<br>');
  }
  holder.innerHTML = sanitizeToHtml(cell.label, document);
  for (const el of holder.querySelectorAll(LOADING_ELEMENTS)) el.remove();
  for (const el of holder.querySelectorAll('[srcset], [background]')) {
    el.removeAttribute('srcset');
    el.removeAttribute('background');
  }
  for (const el of holder.querySelectorAll('[style]')) {
    if (LOADING_STYLE.test(el.getAttribute('style') ?? '')) el.removeAttribute('style');
  }
  return holder.innerHTML;
}
