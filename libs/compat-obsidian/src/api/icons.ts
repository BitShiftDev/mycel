import type { Disposable } from '@mycel/api-v2';
import { currentWorkbench } from './app-context';

/** Fügt `parent` das Icon hinzu; unbekannte Namen zeigen den Platzhalter (Bauplan 8.1). */
export function setIcon(parent: HTMLElement, iconId: string): void {
  const { icons } = currentWorkbench();
  const svg = icons.createElement(parent.ownerDocument, iconId, { placeholder: true });
  parent.replaceChildren(...(svg ? [svg] : []));
}

/** Erzeugt das Icon als `<svg>` oder `null`, wenn der Name unbekannt ist. */
export function getIcon(iconId: string): SVGSVGElement | null {
  const { icons, document } = currentWorkbench();
  return icons.createElement(document, iconId);
}

/** Alle registrierten Icon-Namen. */
export function getIconIds(): string[] {
  return currentWorkbench().icons.names();
}

/**
 * Registriert ein Icon eines Plugins. Laut Entwicklerdoku ist `svgContent` der Inhalt eines
 * `<svg>` mit `viewBox="0 0 100 100"`; ein vollständiges `<svg>` wird ebenfalls angenommen.
 */
export function addIcon(iconId: string, svgContent: string): void {
  const source = svgContent.trimStart().startsWith('<svg')
    ? svgContent
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="currentColor">${svgContent}</svg>`;
  addedIcons.get(iconId)?.dispose();
  addedIcons.set(iconId, currentWorkbench().icons.add(iconId, source));
}

/** Icons, die Plugins mit `addIcon` angemeldet haben; nur diese kann `removeIcon` entfernen. */
const addedIcons = new Map<string, Disposable>();

/** Entfernt ein Icon, das ein Plugin mit {@link addIcon} angemeldet hat. */
export function removeIcon(iconId: string): void {
  addedIcons.get(iconId)?.dispose();
  addedIcons.delete(iconId);
}
