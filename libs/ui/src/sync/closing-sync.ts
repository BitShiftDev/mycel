import { t } from '@mycel/i18n';
import { ModalFrame, type Workbench } from '@mycel/api-v2';

/** Erst danach erscheint der Dialog; meist ist der Abgleich vorher fertig. */
const DIALOG_DELAY_MS = 400;
/** So oft erfährt der Main-Prozess, dass das Fenster noch nicht hängt. */
const PROGRESS_INTERVAL_MS = 2_000;
/** Länger hält der Sync das Beenden nicht auf; der nächste Start holt den Rest nach. */
export const MAX_CLOSING_MS = 60_000;

/**
 * Wartet vor dem Schließen auf einen Abgleich und zeigt nach kurzer Zeit, worauf. „Nicht warten“
 * beendet das Warten sofort. Der Abgleich darf an jeder Stelle abbrechen, siehe `GitSync`.
 *
 * @returns ob der Abgleich fertig wurde.
 */
export async function waitForSync(
  { document, keymap }: Pick<Workbench, 'document' | 'keymap'>,
  sync: Promise<unknown>,
  reportProgress: () => void,
): Promise<boolean> {
  let skip: () => void = () => undefined;
  const skipped = new Promise<false>((resolve) => (skip = () => resolve(false)));
  // Escape und Klick daneben tun nichts: Aus Versehen soll niemand den Upload abbrechen.
  const frame = new ModalFrame({ document, keymap, onCloseRequest: () => undefined });
  const titleEl = document.createElement('div');
  titleEl.className = 'modal-title';
  titleEl.textContent = t('sync.closingTitle');
  const contentEl = document.createElement('div');
  contentEl.className = 'modal-content';
  contentEl.textContent = t('sync.closingText');
  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'modal-button-container';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = t('sync.doNotWait');
  button.addEventListener('click', () => skip());
  buttonsEl.append(button);
  frame.modalEl.append(titleEl, contentEl, buttonsEl);

  reportProgress();
  const progress = setInterval(reportProgress, PROGRESS_INTERVAL_MS);
  const opening = setTimeout(() => frame.open(), DIALOG_DELAY_MS);
  const limit = setTimeout(() => skip(), MAX_CLOSING_MS);
  try {
    return await Promise.race([
      sync.then(
        () => true,
        () => true,
      ),
      skipped,
    ]);
  } finally {
    clearInterval(progress);
    clearTimeout(opening);
    clearTimeout(limit);
    frame.close();
  }
}
