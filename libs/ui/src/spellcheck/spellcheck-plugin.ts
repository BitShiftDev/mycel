import type { CorePlugin } from '../session/core-plugin';
import { SPELLCHECK_BRIDGE } from './spellcheck-bridge';

/**
 * Rechtschreibprüfung als internes Plugin (Bauplan 9.1): Chromium prüft und zeichnet die
 * Wellenlinien; Rechtsklick-Menü, Wörterbuch, Schalter, Befehl und Einstellungen gehören der App.
 *
 * Das Startbundle hat keinen Platz: Hier steht nur der Einstieg, alles Weitere lädt per `import()`
 * nach (`spellcheck-runtime.ts`). Ein Rechtsklick vor dem Laden fände noch kein Menü; das ist ein
 * Zeitfenster von wenigen Millisekunden nach dem Start.
 */
export const spellcheckPlugin: CorePlugin = {
  id: 'spellcheck',
  load({ workbench, injector, disposables }) {
    const bridge = injector.get(SPELLCHECK_BRIDGE);
    // Scheitert das Nachladen, landet die Ablehnung im Fehlerprotokoll (`captureErrors`); ein
    // eigenes `catch` kostet Bytes im Startbundle.
    if (bridge) {
      void import('./spellcheck-runtime').then((runtime) =>
        runtime.startSpellcheckRuntime({ workbench, bridge, disposables }),
      );
    }
  },
};
