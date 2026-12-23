import { t } from '@mycel/i18n';
import type { Keymap } from '../keymap/keymap';
import { ModalFrame } from './modal-frame';

export interface TextDialogOptions {
  readonly document: Document;
  readonly keymap: Keymap;
  readonly title: string;
  readonly value?: string;
  readonly placeholder?: string;
  readonly submitLabel: string;
}

/**
 * Fragt eine Zeile Text ab, etwa eine Adresse oder einen Namen. Liefert `null`, wenn der
 * Dialog abgebrochen wird.
 */
export function askForText(options: TextDialogOptions): Promise<string | null> {
  const { document } = options;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      frame.close();
      resolve(value);
    };
    const frame = new ModalFrame({
      document,
      keymap: options.keymap,
      onCloseRequest: () => finish(null),
    });
    const titleEl = document.createElement('div');
    titleEl.className = 'modal-title';
    titleEl.textContent = options.title;
    const form = document.createElement('form');
    form.className = 'modal-content mycel-text-dialog';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = options.value ?? '';
    input.placeholder = options.placeholder ?? '';
    input.setAttribute('aria-label', options.title);
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'modal-button-container';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = t('common.cancel');
    cancel.addEventListener('click', () => finish(null));
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'mod-cta';
    submit.textContent = options.submitLabel;
    buttonsEl.append(cancel, submit);
    form.append(input, buttonsEl);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      finish(input.value.trim());
    });
    frame.modalEl.append(titleEl, form);
    frame.open();
    input.focus();
    input.select();
  });
}
