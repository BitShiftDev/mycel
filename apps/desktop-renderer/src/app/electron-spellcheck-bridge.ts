import type { SpellcheckBridge } from '@mycel/ui';
import type { IpcRendererLike } from './electron-spellcheck-control';

/**
 * Die Rechtschreibprüfung über `ipcRenderer`, am Angular-Bundler vorbei (Bauplan 4.1, Regel 6).
 * Im Browser oder in Unit-Tests gibt es kein `require`; dann `null`.
 *
 * Hier steht nur der Einstieg: Alles andere liegt in `electron-spellcheck-control.ts` und lädt
 * per `import()` nach, weil das Startbundle keinen Platz hat (Bauplan 9.1, Schritt 4).
 *
 * Popout-Fenster laufen im JavaScript-Kontext des Hauptfensters; ihre Meldungen kommen über
 * denselben `ipcRenderer` an (siehe `spellcheck-popout.e2e.ts`).
 */
export function createElectronSpellcheckBridge(): SpellcheckBridge | null {
  // Auf dem Handy prüft die Tastatur die Rechtschreibung selbst.
  const nodeRequire = (globalThis as { require?: (id: string) => unknown }).require;
  if (typeof nodeRequire !== 'function') return null;
  const { ipcRenderer } = nodeRequire('electron') as { ipcRenderer: IpcRendererLike };
  return {
    control: async () =>
      (await import('./electron-spellcheck-control')).createElectronSpellcheckControl(ipcRenderer),
  };
}
