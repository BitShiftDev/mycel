/**
 * Bausteine für eigene Einstellungs-Tabs der App als reines DOM, mit denselben Strukturklassen wie
 * `Setting` der Plugin-API (`setting-item`, `checkbox-container`, `dropdown` …), damit Themes sie
 * gleich darstellen (Bauplan 6.3). Die Kompatibilitätsschicht hat ihre eigene Klasse, weil sie der
 * Plugin-API folgen muss; diese hier sind bewusst schlicht.
 */
export interface SettingRow {
  readonly settingEl: HTMLElement;
  readonly nameEl: HTMLElement;
  readonly descEl: HTMLElement;
  readonly controlEl: HTMLElement;
}

export interface SettingRowOptions {
  readonly name: string;
  readonly desc?: string;
  /** Überschrift eines Abschnitts statt einer Einstellung. */
  readonly heading?: boolean;
}

function child<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const el = parent.ownerDocument.createElement(tag);
  if (className) el.className = className;
  parent.append(el);
  return el;
}

export function createSettingRow(parent: HTMLElement, options: SettingRowOptions): SettingRow {
  const settingEl = child(parent, 'div', 'setting-item');
  if (options.heading) settingEl.classList.add('setting-item-heading');
  const infoEl = child(settingEl, 'div', 'setting-item-info');
  const nameEl = child(infoEl, 'div', 'setting-item-name');
  nameEl.textContent = options.name;
  const descEl = child(infoEl, 'div', 'setting-item-description');
  descEl.textContent = options.desc ?? '';
  const controlEl = child(settingEl, 'div', 'setting-item-control');
  return { settingEl, nameEl, descEl, controlEl };
}

/** Schalter wie `ToggleComponent`; bedienbar mit Maus, Leertaste und Eingabe. */
export function addToggle(
  controlEl: HTMLElement,
  options: { value: boolean; label: string; onChange: (value: boolean) => void },
): HTMLElement {
  const toggleEl = child(controlEl, 'div', 'checkbox-container');
  toggleEl.setAttribute('role', 'switch');
  toggleEl.setAttribute('tabindex', '0');
  toggleEl.setAttribute('aria-label', options.label);
  const inputEl = child(toggleEl, 'input');
  inputEl.type = 'checkbox';
  inputEl.tabIndex = -1;
  const set = (on: boolean) => {
    toggleEl.classList.toggle('is-enabled', on);
    toggleEl.setAttribute('aria-checked', String(on));
    inputEl.checked = on;
  };
  set(options.value);
  const flip = () => {
    const next = !toggleEl.classList.contains('is-enabled');
    set(next);
    options.onChange(next);
  };
  toggleEl.addEventListener('click', (event) => {
    event.preventDefault();
    flip();
  });
  toggleEl.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    flip();
  });
  return toggleEl;
}

export function addDropdown(
  controlEl: HTMLElement,
  options: {
    entries: readonly (readonly [value: string, label: string])[];
    value: string;
    label: string;
    onChange: (value: string) => void;
  },
): HTMLSelectElement {
  const selectEl = child(controlEl, 'select', 'dropdown');
  selectEl.setAttribute('aria-label', options.label);
  for (const [value, label] of options.entries) {
    const optionEl = child(selectEl, 'option');
    optionEl.value = value;
    optionEl.textContent = label;
  }
  selectEl.value = options.value;
  selectEl.addEventListener('change', () => options.onChange(selectEl.value));
  return selectEl;
}

export function addButton(
  controlEl: HTMLElement,
  options: { text: string; onClick: () => void; label?: string },
): HTMLButtonElement {
  const buttonEl = child(controlEl, 'button');
  buttonEl.type = 'button';
  buttonEl.textContent = options.text;
  if (options.label) buttonEl.setAttribute('aria-label', options.label);
  buttonEl.addEventListener('click', () => options.onClick());
  return buttonEl;
}

/** Textfeld, das erst beim Verlassen oder mit Eingabe übernimmt. */
export function addTextInput(
  controlEl: HTMLElement,
  options: { value: string; placeholder: string; label: string; onChange: (value: string) => void },
): HTMLInputElement {
  const inputEl = child(controlEl, 'input');
  inputEl.type = 'text';
  inputEl.spellcheck = false;
  inputEl.value = options.value;
  inputEl.placeholder = options.placeholder;
  inputEl.setAttribute('aria-label', options.label);
  inputEl.addEventListener('change', () => options.onChange(inputEl.value));
  return inputEl;
}
