import { t } from '@mycel/i18n';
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
    showError(document, t('spellcheck.addFailed'), error);
    return;
  }
  showNotice(document, t('spellcheck.added', { word }), {
    duration: UNDO_DURATION_MS,
    action: {
      label: t('app.undo'),
      run: () => {
        bridge.removeWord(word).then(
          () => showNotice(document, t('spellcheck.removedAgain', { word })),
          (error: unknown) => showError(document, t('app.undoFailed'), error),
        );
      },
    },
  });
}
