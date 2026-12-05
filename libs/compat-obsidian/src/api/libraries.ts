import { currentWorkbench } from './app-context';

/** Lädt MathJax; danach steht `window.MathJax` bereit (`obsidian.d.ts`, Bauplan 6.2, Stufe 1). */
export async function loadMathJax(): Promise<void> {
  await currentWorkbench().libraries.loadMathJax();
}

/**
 * Eine Formel als Element. Ohne vorheriges `loadMathJax` füllt es sich nachträglich. Das
 * Stylesheet folgt mit `finishRenderMath`.
 */
export function renderMath(source: string, display: boolean): HTMLElement {
  return currentWorkbench().libraries.renderMath(source, display);
}

/** Schreibt das Stylesheet zu den gesetzten Formeln. */
export async function finishRenderMath(): Promise<void> {
  const libraries = currentWorkbench().libraries;
  await libraries.loadMathJax();
  libraries.flushMath();
}

/** Lädt Mermaid und liefert dasselbe Objekt wie `window.mermaid`. */
export function loadMermaid(): Promise<unknown> {
  return currentWorkbench().libraries.loadMermaid();
}

/** Lädt Prism und liefert dasselbe Objekt wie `window.Prism`. */
export function loadPrism(): Promise<unknown> {
  return currentWorkbench().libraries.loadPrism();
}

/** Lädt PixiJS und liefert dasselbe Objekt wie `window.PIXI`. */
export function loadPixi(): Promise<unknown> {
  return currentWorkbench().libraries.loadPixi();
}

/** Lädt PDF.js und liefert dasselbe Objekt wie `window.pdfjsLib`. */
export function loadPdfJs(): Promise<unknown> {
  return currentWorkbench().libraries.loadPdfJs();
}
