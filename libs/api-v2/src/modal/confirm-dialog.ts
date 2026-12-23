import { t } from '@mycel/i18n';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from './modal-frame';

export interface ConfirmDialogOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  readonly title: string;
  readonly message: string;
  /** Beschriftung des Knopfs, der die Aktion ausführt; benennt die Aktion, nicht „OK“. */
  readonly confirmLabel: string;
  /** Die Aktion ist heikel: Der Knopf trägt `mod-warning`, und der Fokus liegt auf „Abbrechen“. */
  readonly warning?: boolean;
}

/**
 * Bestätigungsdialog als reines DOM (`.modal` mit `.modal-title`, `.modal-content` und
 * `.modal-button-container`). Nur für Unumkehrbares: Alles, was sich zurücknehmen lässt,
 * läuft sofort und bietet Rückgängig an (Leitlinie „Rückgängig statt Rückfrage“). Escape und
 * Klick daneben brechen ab.
 */
export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  const { document } = options;
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value: boolean) => {
      if (answered) return;
      answered = true;
      frame.close();
      resolve(value);
    };
    const frame = new ModalFrame({
      document,
      keymap: options.keymap,
      onCloseRequest: () => answer(false),
    });
    const titleEl = document.createElement('div');
    titleEl.className = 'modal-title';
    titleEl.textContent = options.title;
    const contentEl = document.createElement('div');
    contentEl.className = 'modal-content';
    contentEl.textContent = options.message;
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'modal-button-container';
    const confirm = document.createElement('button');
    confirm.className = options.warning ? 'mod-warning' : 'mod-cta';
    confirm.textContent = options.confirmLabel;
    confirm.addEventListener('click', () => answer(true));
    const cancel = document.createElement('button');
    cancel.textContent = t('common.cancel');
    cancel.addEventListener('click', () => answer(false));
    buttonsEl.append(confirm, cancel);
    frame.modalEl.append(titleEl, contentEl, buttonsEl);
    frame.open();
    (options.warning ? cancel : confirm).focus();
  });
}
