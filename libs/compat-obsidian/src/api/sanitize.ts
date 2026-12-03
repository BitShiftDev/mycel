import { sanitizeToFragment } from '@mycel/api-v2';
import { currentWorkbench } from './app-context';

/**
 * Wandelt HTML in DOM um und entfernt Skripte, Formulare und globale Stylesheets, wie
 * `sanitizeHTMLToDom` in `obsidian.d.ts`. Nutzt denselben Sanitizer wie die Leseansicht.
 */
export function sanitizeHTMLToDom(html: string): DocumentFragment {
  return sanitizeToFragment(html, currentWorkbench().document);
}
