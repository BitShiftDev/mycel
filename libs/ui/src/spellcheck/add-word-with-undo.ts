import { showNotice } from '@mycel/api-v2';
import { showError } from '../workspace/offer-undo';
import type { SpellcheckControl } from './spellcheck-bridge';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

/**
 * Nimmt `word` ins eigene Wörterbuch auf und bietet „Rückgängig“ an, ohne vorher zu fragen
 * (Leitlinie „Rückgängig statt Rückfrage“). Der Hinweis erscheint im Fenster des Editors. Lädt
 * erst bei der ersten Aufnahme nach, damit das Startbundle klein bleibt (siehe
 * `spellcheck-plugin.ts`).
 */
export async function addWordWithUndo(
  bridge: Pick<SpellcheckControl, 'addWord' | 'removeWord'>,
  word: string,
  document: Document,
): Promise<void> {
  try {
    await bridge.addWord(word);
  } catch (error) {
    showError(document, 'Das Wort ließ sich nicht ins Wörterbuch aufnehmen', error);
    return;
  }
  showNotice(document, `„${word}“ steht jetzt im Wörterbuch.`, {
    duration: UNDO_DURATION_MS,
    action: {
      label: 'Rückgängig',
      run: () => {
        bridge.removeWord(word).then(
          () => showNotice(document, `„${word}“ ist wieder aus dem Wörterbuch entfernt.`),
          (error: unknown) => showError(document, 'Rückgängig ist gescheitert', error),
        );
      },
    },
  });
}
