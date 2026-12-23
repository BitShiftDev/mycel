import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { createChild } from '../dom/create-element';
import { ButtonComponent } from './components';
import { Modal } from './modal';

/** Rückruf und Rolle je Knopf; außerhalb der Instanz, siehe `Component`. */
const buttonState = new WeakMap<
  ConfirmationButton,
  { handler: ((evt: MouseEvent) => unknown) | null; initialFocus: boolean }
>();

/**
 * Knopf in der Knopfzeile eines {@link ConfirmationModal}. Ein Klick schließt den Dialog, sobald
 * der Rückruf fertig ist, außer er liefert einen wahren Wert (etwa bei einem Eingabefehler).
 */
export class ConfirmationButton extends ButtonComponent {
  /** @internal Erzeugt nur `ConfirmationModal.addButton`. */
  constructor(containerEl: HTMLElement, modal: Modal) {
    super(containerEl);
    buttonState.set(this, { handler: null, initialFocus: false });
    this.buttonEl.addEventListener('click', (evt) => {
      void (async () => {
        const handler = buttonState.get(this)?.handler;
        let keepOpen: unknown = false;
        try {
          keepOpen = await handler?.(evt);
        } catch (error) {
          console.error('Fehler in einem Knopf eines ConfirmationModal:', error);
          keepOpen = true;
        }
        if (!keepOpen) modal.close();
      })();
    });
  }

  override onClick(handler: (evt: MouseEvent) => unknown): this {
    const state = buttonState.get(this);
    if (state) state.handler = handler;
    return this;
  }

  setInitialFocus(): this {
    const state = buttonState.get(this);
    if (state) state.initialFocus = true;
    return this;
  }

  setSecondary(): this {
    this.buttonEl.classList.add('mod-secondary');
    return this;
  }

  setCancel(): this {
    this.buttonEl.classList.add('mod-cancel');
    return this;
  }
}

/**
 * Dialog, der eine Aktion bestätigen lässt (seit API 1.13): Text in `contentEl`, Knöpfe in
 * `buttonContainerEl` (`.modal-button-container`).
 */
export class ConfirmationModal extends Modal {
  buttonContainerEl: HTMLElement;
  #buttons: ConfirmationButton[] = [];

  constructor(app: App) {
    super(app);
    this.modalEl.classList.add('mod-confirmation');
    this.buttonContainerEl = createChild(this.modalEl, 'div', 'modal-button-container');
  }

  addClass(cls: string): this {
    this.modalEl.classList.add(cls);
    return this;
  }

  addCheckbox(label: string, cb: (value: boolean) => unknown): this {
    const labelEl = createChild(this.buttonContainerEl, 'label', 'mod-checkbox');
    const inputEl = createChild(labelEl, 'input', { type: 'checkbox', attr: { tabindex: '-1' } });
    labelEl.append(label);
    inputEl.addEventListener('change', () => void cb(inputEl.checked));
    return this;
  }

  addButton(cb: (btn: ConfirmationButton) => unknown): this {
    const button = new ConfirmationButton(this.buttonContainerEl, this);
    this.#buttons.push(button);
    cb(button);
    return this;
  }

  addCancelButton(text = t('common.cancel')): this {
    return this.addButton((button) => button.setButtonText(text).setCancel());
  }

  override open(): void {
    super.open();
    const focus = [...this.#buttons]
      .reverse()
      .find((button) => buttonState.get(button)?.initialFocus);
    focus?.buttonEl.focus();
  }
}
