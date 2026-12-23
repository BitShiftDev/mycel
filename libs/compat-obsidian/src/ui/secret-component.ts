import { t } from '@mycel/i18n';
import { isSecretId } from '@mycel/api-v2';
import type { App } from '../api/app';
import { createChild } from '../dom/create-element';
import { BaseComponent } from './components';

/**
 * Wählt ein Geheimnis aus `app.secretStorage` für eine Einstellung; der Wert ist die ID.
 *
 * Neue Geheimnisse entstehen direkt in der Zeile statt in einem weiteren Dialog über den
 * Einstellungen. Der Wert steht nur im Passwortfeld und wird nie wieder angezeigt.
 */
export class SecretComponent extends BaseComponent {
  readonly #app: App;
  readonly #selectEl: HTMLSelectElement;
  readonly #addEl: HTMLButtonElement;
  readonly #formEl: HTMLElement;
  readonly #idEl: HTMLInputElement;
  readonly #valueEl: HTMLInputElement;
  readonly #saveEl: HTMLButtonElement;
  readonly #errorEl: HTMLElement;
  #value = '';
  #callback: ((value: string | null) => unknown) | undefined;

  constructor(app: App, containerEl: HTMLElement) {
    super();
    this.#app = app;
    const rootEl = createChild(containerEl, 'div', 'secret-component');
    const rowEl = createChild(rootEl, 'div', 'secret-component-row');
    this.#selectEl = createChild(rowEl, 'select', 'dropdown');
    this.#selectEl.setAttribute('aria-label', t('pluginUi.chooseSecret'));
    this.#addEl = createChild(rowEl, 'button', { text: t('pluginUi.newSecret'), type: 'button' });
    this.#formEl = createChild(rootEl, 'div', 'secret-component-form');
    this.#formEl.hidden = true;
    this.#idEl = createChild(this.#formEl, 'input', { type: 'text' });
    this.#idEl.placeholder = t('pluginUi.secretNameExample');
    this.#idEl.setAttribute('aria-label', t('pluginUi.secretName'));
    this.#valueEl = createChild(this.#formEl, 'input', { type: 'password' });
    this.#valueEl.placeholder = t('pluginUi.value');
    this.#valueEl.setAttribute('aria-label', t('pluginUi.secretValue'));
    this.#saveEl = createChild(this.#formEl, 'button', {
      text: t('common.save'),
      type: 'button',
      cls: 'mod-cta',
    });
    this.#errorEl = createChild(this.#formEl, 'div', 'setting-item-error');
    this.#errorEl.setAttribute('role', 'alert');

    this.#refresh();
    this.#selectEl.addEventListener('focus', () => this.#refresh());
    this.#selectEl.addEventListener('change', () => this.#choose(this.#selectEl.value));
    this.#addEl.addEventListener('click', () => {
      this.#formEl.hidden = !this.#formEl.hidden;
      if (!this.#formEl.hidden) this.#idEl.focus();
    });
    this.#saveEl.addEventListener('click', () => this.#save());
    this.#formEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.target === this.#saveEl) return;
      event.preventDefault();
      this.#save();
    });
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    for (const el of [this.#selectEl, this.#addEl, this.#idEl, this.#valueEl, this.#saveEl]) {
      el.disabled = disabled;
    }
    return this;
  }

  /** ID des gewählten Geheimnisses; leer für keines. */
  setValue(value: string): this {
    this.#value = value;
    this.#refresh();
    return this;
  }

  onChange(cb: (value: string | null) => unknown): this {
    this.#callback = cb;
    return this;
  }

  #refresh(): void {
    const ids = this.#app.secretStorage.listSecrets();
    // Ein gespeicherter Name, dessen Geheimnis fehlt, etwa auf einem anderen Rechner.
    const missing = this.#value !== '' && !ids.includes(this.#value);
    this.#selectEl.replaceChildren();
    createChild(this.#selectEl, 'option', { value: '', text: t('pluginUi.noSecret') });
    for (const id of ids) createChild(this.#selectEl, 'option', { value: id, text: id });
    if (missing) {
      createChild(this.#selectEl, 'option', {
        value: this.#value,
        text: t('pluginUi.secretMissing', { name: this.#value }),
      });
    }
    this.#selectEl.value = this.#value;
  }

  #choose(value: string): void {
    this.#value = value;
    void this.#callback?.(value === '' ? null : value);
  }

  #save(): void {
    const id = this.#idEl.value.trim();
    const value = this.#valueEl.value;
    if (!isSecretId(id)) {
      this.#errorEl.textContent = t('pluginUi.secretNameInvalid');
      this.#idEl.focus();
      return;
    }
    if (value === '') {
      this.#errorEl.textContent = t('pluginUi.secretValueMissing');
      this.#valueEl.focus();
      return;
    }
    this.#app.secretStorage.setSecret(id, value);
    this.#errorEl.textContent = '';
    this.#idEl.value = '';
    this.#valueEl.value = '';
    this.#formEl.hidden = true;
    this.#value = id;
    this.#refresh();
    this.#choose(id);
  }
}
