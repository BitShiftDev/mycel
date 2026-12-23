import { t } from '@mycel/i18n';

export interface ScriptOptions {
  /** ES-Modul statt klassischem Skript, etwa PDF.js. */
  readonly module?: boolean;
}

/** Lädt eine Skriptdatei in das Dokument; erfüllt sich, wenn sie ausgeführt ist. */
export type ScriptLoader = (url: string, options?: ScriptOptions) => Promise<void>;

/**
 * `<script>`-Elemente statt `import()`: MathJax, Mermaid, Prism und PDF.js setzen globale Namen,
 * auf die Plugins zugreifen (`window.MathJax`, `window.mermaid`, `window.Prism`,
 * `window.pdfjsLib`), und sie bleiben so aus den Bundles heraus.
 */
export function domScriptLoader(document: Document): ScriptLoader {
  return (url, options) =>
    new Promise((resolve, reject) => {
      const script = document.createElement('script');
      if (options?.module) script.type = 'module';
      script.src = url;
      script.addEventListener('load', () => resolve());
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error(t('rendering.loadFailed', { url })));
      });
      document.head.append(script);
    });
}
