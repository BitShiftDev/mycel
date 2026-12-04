/** Lädt eine Skriptdatei in das Dokument; erfüllt sich, wenn sie ausgeführt ist. */
export type ScriptLoader = (url: string) => Promise<void>;

/**
 * Klassische `<script>`-Elemente statt `import()`: MathJax, Mermaid und Prism setzen globale
 * Namen, auf die Plugins zugreifen (`window.MathJax`, `window.mermaid`, `window.Prism`), und sie
 * bleiben so aus den Bundles heraus.
 */
export function domScriptLoader(document: Document): ScriptLoader {
  return (url) =>
    new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.addEventListener('load', () => resolve());
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error(`„${url}“ ließ sich nicht laden. Ist die Installation vollständig?`));
      });
      document.head.append(script);
    });
}
