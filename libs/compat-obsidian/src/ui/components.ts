import { t } from '@mycel/i18n';
import moment from 'moment';
import { setIcon } from '../api/icons';
import { createChild } from '../dom/create-element';

/**
 * Bedienelemente für `Setting` und eigene Dialoge (Bauplan 6.2, Stufe 1), als reines DOM mit den
 * Klassen, die Themes erwarten. Interner Zustand liegt in `#`-Feldern, damit Unterklassen in
 * Plugins nichts überschreiben.
 */
export abstract class BaseComponent {
  disabled = false;

  then(cb: (component: this) => unknown): this {
    cb(this);
    return this;
  }

  setDisabled(disabled: boolean): this {
    this.disabled = disabled;
    return this;
  }
}

export abstract class ValueComponent<T> extends BaseComponent {
  /**
   * Hängt unter `listeners[key]` eine Funktion ein, die den Wert liest und, mit Argument
   * aufgerufen, auch setzt.
   */
  registerOptionListener(listeners: Record<string, (value?: T) => T>, key: string): this {
    listeners[key] = (value?: T) => {
      if (value !== undefined) this.setValue(value);
      return this.getValue();
    };
    return this;
  }

  abstract getValue(): T;
  abstract setValue(value: T): this;
}

export class ButtonComponent extends BaseComponent {
  buttonEl: HTMLButtonElement;

  constructor(containerEl: HTMLElement) {
    super();
    this.buttonEl = createChild(containerEl, 'button');
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.buttonEl.disabled = disabled;
    return this;
  }

  setCta(): this {
    this.buttonEl.classList.add('mod-cta');
    return this;
  }

  removeCta(): this {
    this.buttonEl.classList.remove('mod-cta');
    return this;
  }

  setWarning(): this {
    this.buttonEl.classList.add('mod-warning');
    return this;
  }

  setDestructive(): this {
    this.buttonEl.classList.add('mod-destructive');
    return this;
  }

  removeDestructive(): this {
    this.buttonEl.classList.remove('mod-destructive');
    return this;
  }

  setTooltip(tooltip: string): this {
    this.buttonEl.setAttribute('aria-label', tooltip);
    return this;
  }

  setButtonText(name: string): this {
    this.buttonEl.textContent = name;
    return this;
  }

  setIcon(icon: string): this {
    setIcon(this.buttonEl, icon);
    return this;
  }

  setClass(cls: string): this {
    this.buttonEl.classList.add(cls);
    return this;
  }

  onClick(callback: (evt: MouseEvent) => unknown): this {
    this.buttonEl.addEventListener('click', (evt) => void callback(evt));
    return this;
  }
}

export class ExtraButtonComponent extends BaseComponent {
  extraSettingsEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    super();
    this.extraSettingsEl = createChild(containerEl, 'div', {
      cls: 'clickable-icon extra-setting-button',
      attr: { role: 'button', tabindex: 0 },
    });
    setIcon(this.extraSettingsEl, 'settings');
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.extraSettingsEl.classList.toggle('is-disabled', disabled);
    return this;
  }

  setTooltip(tooltip: string): this {
    this.extraSettingsEl.setAttribute('aria-label', tooltip);
    return this;
  }

  setIcon(icon: string): this {
    setIcon(this.extraSettingsEl, icon);
    return this;
  }

  onClick(callback: () => unknown): this {
    this.extraSettingsEl.addEventListener('click', () => {
      if (!this.disabled) void callback();
    });
    return this;
  }
}

export class ToggleComponent extends ValueComponent<boolean> {
  toggleEl: HTMLElement;
  #inputEl: HTMLInputElement;
  #callback: ((value: boolean) => unknown) | undefined;

  constructor(containerEl: HTMLElement) {
    super();
    this.toggleEl = createChild(containerEl, 'div', {
      cls: 'checkbox-container',
      attr: { role: 'switch', 'aria-checked': 'false', tabindex: 0 },
    });
    this.#inputEl = createChild(this.toggleEl, 'input', {
      type: 'checkbox',
      attr: { tabindex: -1 },
    });
    this.toggleEl.addEventListener('click', (evt) => {
      evt.preventDefault();
      this.onClick();
    });
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.#inputEl.disabled = disabled;
    this.toggleEl.classList.toggle('is-disabled', disabled);
    return this;
  }

  getValue(): boolean {
    return this.toggleEl.classList.contains('is-enabled');
  }

  setValue(on: boolean): this {
    this.toggleEl.classList.toggle('is-enabled', on);
    this.toggleEl.setAttribute('aria-checked', String(on));
    this.#inputEl.checked = on;
    return this;
  }

  setTooltip(tooltip: string): this {
    this.toggleEl.setAttribute('aria-label', tooltip);
    return this;
  }

  onClick(): void {
    if (this.disabled) return;
    this.setValue(!this.getValue());
    void this.#callback?.(this.getValue());
  }

  onChange(callback: (value: boolean) => unknown): this {
    this.#callback = callback;
    return this;
  }
}

export class AbstractTextComponent<
  T extends HTMLInputElement | HTMLTextAreaElement,
> extends ValueComponent<string> {
  inputEl: T;
  #callback: ((value: string) => unknown) | undefined;

  constructor(inputEl: T) {
    super();
    this.inputEl = inputEl;
    this.inputEl.addEventListener('input', () => this.onChanged());
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.inputEl.disabled = disabled;
    return this;
  }

  getValue(): string {
    return this.inputEl.value;
  }

  setValue(value: string): this {
    this.inputEl.value = value;
    return this;
  }

  setPlaceholder(placeholder: string): this {
    this.inputEl.placeholder = placeholder;
    return this;
  }

  onChanged(): void {
    void this.#callback?.(this.getValue());
  }

  onChange(callback: (value: string) => unknown): this {
    this.#callback = callback;
    return this;
  }
}

export class TextComponent extends AbstractTextComponent<HTMLInputElement> {
  constructor(containerEl: HTMLElement) {
    super(createChild(containerEl, 'input', { type: 'text', attr: { spellcheck: false } }));
  }
}

export class TextAreaComponent extends AbstractTextComponent<HTMLTextAreaElement> {
  constructor(containerEl: HTMLElement) {
    super(createChild(containerEl, 'textarea'));
  }
}

export class DropdownComponent extends ValueComponent<string> {
  selectEl: HTMLSelectElement;
  #callback: ((value: string) => unknown) | undefined;

  constructor(containerEl: HTMLElement) {
    super();
    this.selectEl = createChild(containerEl, 'select', 'dropdown');
    this.selectEl.addEventListener('change', () => void this.#callback?.(this.getValue()));
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.selectEl.disabled = disabled;
    return this;
  }

  addOption(value: string, display: string): this {
    createChild(this.selectEl, 'option', { value, text: display });
    return this;
  }

  addOptions(options: Record<string, string>): this {
    for (const [value, display] of Object.entries(options)) this.addOption(value, display);
    return this;
  }

  getValue(): string {
    return this.selectEl.value;
  }

  setValue(value: string): this {
    this.selectEl.value = value;
    return this;
  }

  onChange(callback: (value: string) => unknown): this {
    this.#callback = callback;
    return this;
  }
}

export class SliderComponent extends ValueComponent<number> {
  sliderEl: HTMLInputElement;
  #callback: ((value: number) => unknown) | undefined;
  #instant = false;
  #format: (value: number) => string = String;

  constructor(containerEl: HTMLElement) {
    super();
    this.sliderEl = createChild(containerEl, 'input', { type: 'range', cls: 'slider' });
    const notify = (instant: boolean) => {
      if (instant === this.#instant) void this.#callback?.(this.getValue());
    };
    this.sliderEl.addEventListener('input', () => notify(true));
    this.sliderEl.addEventListener('change', () => notify(false));
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.sliderEl.disabled = disabled;
    return this;
  }

  /** `true`: Änderungen schon beim Ziehen melden, sonst erst beim Loslassen. */
  setInstant(instant: boolean): this {
    this.#instant = instant;
    return this;
  }

  setLimits(min: number | null, max: number | null, step: number | 'any'): this {
    if (min !== null) this.sliderEl.min = String(min);
    if (max !== null) this.sliderEl.max = String(max);
    this.sliderEl.step = String(step);
    return this;
  }

  getValue(): number {
    return Number(this.sliderEl.value);
  }

  setValue(value: number): this {
    this.sliderEl.value = String(value);
    this.sliderEl.setAttribute('aria-valuetext', this.getValuePretty());
    return this;
  }

  getValuePretty(): string {
    return this.#format(this.getValue());
  }

  setDisplayFormat(format: (value: number) => string): this {
    this.#format = format;
    return this;
  }

  /** Zeigt den Wert als Tooltip; bis Tooltips kommen, als `aria-label`. */
  setDynamicTooltip(): this {
    this.sliderEl.addEventListener('input', () =>
      this.sliderEl.setAttribute('aria-label', this.getValuePretty()),
    );
    return this;
  }

  onChange(callback: (value: number) => unknown): this {
    this.#callback = callback;
    return this;
  }
}

/** Farbe in `#rrggbb`, wie `HexString` in `obsidian.d.ts`. */
export type HexString = string;

/** Rot, Grün, Blau je 0–255. */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Farbton 0–360, Sättigung und Helligkeit 0–100. */
export interface HSL {
  h: number;
  s: number;
  l: number;
}

/** Liest `#rgb` oder `#rrggbb`; Ungültiges wird Schwarz. */
export function hexToRgb(hex: string): RGB {
  let digits = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(digits)) digits = [...digits].map((d) => d + d).join('');
  if (!/^[0-9a-f]{6}$/i.test(digits)) return { r: 0, g: 0, b: 0 };
  const value = Number.parseInt(digits, 16);
  return { r: (value >> 16) & 0xff, g: (value >> 8) & 0xff, b: value & 0xff };
}

/** Rechnet HSL (Grad, Prozent, Prozent) in RGB um; Werte außerhalb werden begrenzt. */
export function hslToRgb({ h, s, l }: HSL): RGB {
  const hue = (((h % 360) + 360) % 360) / 60;
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const lightness = Math.max(0, Math.min(100, l)) / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const second = chroma * (1 - Math.abs((hue % 2) - 1));
  const sector = Math.floor(hue);
  const [red, green, blue] =
    sector === 0
      ? [chroma, second, 0]
      : sector === 1
        ? [second, chroma, 0]
        : sector === 2
          ? [0, chroma, second]
          : sector === 3
            ? [0, second, chroma]
            : sector === 4
              ? [second, 0, chroma]
              : [chroma, 0, second];
  const match = lightness - chroma / 2;
  const channel = (value: number) => Math.round((value + match) * 255);
  return { r: channel(red), g: channel(green), b: channel(blue) };
}

/** Rechnet RGB in HSL um, gerundet auf ganze Zahlen wie in `obsidian.d.ts` beschrieben. */
export function rgbToHsl({ r, g, b }: RGB): HSL {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l: Math.round(lightness * 100) };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  return {
    h: Math.round((hue * 60 + 360) % 360),
    s: Math.round(saturation * 100),
    l: Math.round(lightness * 100),
  };
}

/** Farbwähler: `<input type="color">` (Bauplan 6.2, Stufe 1). */
export class ColorComponent extends ValueComponent<string> {
  colorPickerEl: HTMLInputElement;
  #callback: ((value: string) => unknown) | undefined;

  constructor(containerEl: HTMLElement) {
    super();
    this.colorPickerEl = createChild(containerEl, 'input', { type: 'color' });
    this.colorPickerEl.addEventListener('input', () => void this.#callback?.(this.getValue()));
  }

  override setDisabled(disabled: boolean): this {
    super.setDisabled(disabled);
    this.colorPickerEl.disabled = disabled;
    return this;
  }

  getValue(): HexString {
    return this.colorPickerEl.value;
  }

  getValueRgb(): RGB {
    return hexToRgb(this.getValue());
  }

  getValueHsl(): HSL {
    return rgbToHsl(this.getValueRgb());
  }

  setValue(value: HexString): this {
    this.colorPickerEl.value = value;
    return this;
  }

  setValueRgb(rgb: RGB): this {
    const hex = [rgb.r, rgb.g, rgb.b]
      .map((part) =>
        Math.max(0, Math.min(255, Math.round(part)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
    return this.setValue(`#${hex}`);
  }

  /** Setzt die Farbe als HSL (Pretty Properties); gespeichert wird sie wie immer als Hex. */
  setValueHsl(hsl: HSL): this {
    return this.setValueRgb(hslToRgb(hsl));
  }

  onChange(callback: (value: string) => unknown): this {
    this.#callback = callback;
    return this;
  }
}

/** Suchfeld mit Löschknopf, in `.search-input-container` wie in Themes erwartet. */
export class SearchComponent extends AbstractTextComponent<HTMLInputElement> {
  clearButtonEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    const wrapperEl = createChild(containerEl, 'div', 'search-input-container');
    super(
      createChild(wrapperEl, 'input', {
        type: 'search',
        attr: { enterkeyhint: 'search', spellcheck: false },
      }),
    );
    this.clearButtonEl = createChild(wrapperEl, 'div', {
      cls: 'search-input-clear-button',
      attr: { 'aria-label': t('pluginUi.clearSearch') },
    });
    this.clearButtonEl.addEventListener('click', () => {
      this.inputEl.value = '';
      this.onChanged();
      this.inputEl.focus();
    });
    this.#toggleClear();
  }

  override setValue(value: string): this {
    super.setValue(value);
    this.#toggleClear();
    return this;
  }

  override onChanged(): void {
    this.#toggleClear();
    super.onChanged();
  }

  #toggleClear(): void {
    this.clearButtonEl.toggleAttribute('hidden', this.inputEl.value === '');
  }
}

/** Textfeld für ein Moment-Format mit Beispielausgabe in `sampleEl`. */
export class MomentFormatComponent extends TextComponent {
  sampleEl: HTMLElement;
  #defaultFormat = '';

  constructor(containerEl: HTMLElement) {
    super(containerEl);
    this.sampleEl = createChild(containerEl, 'span', 'u-pop');
  }

  setDefaultFormat(defaultFormat: string): this {
    this.#defaultFormat = defaultFormat;
    this.setPlaceholder(defaultFormat);
    this.updateSample();
    return this;
  }

  setSampleEl(sampleEl: HTMLElement): this {
    this.sampleEl = sampleEl;
    this.updateSample();
    return this;
  }

  override setValue(value: string): this {
    super.setValue(value);
    this.updateSample();
    return this;
  }

  override onChanged(): void {
    this.updateSample();
    super.onChanged();
  }

  updateSample(): void {
    this.sampleEl.textContent = moment().format(this.getValue() || this.#defaultFormat);
  }
}

/** Nur lesbarer Wert einer Zeile mit Warnzeichen (seit API 1.13.1). */
export class DisplayValueComponent {
  valueEl: HTMLElement;
  #warningEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.valueEl = createChild(containerEl, 'span', 'mycel-setting-value');
    this.#warningEl = createChild(containerEl, 'span', {
      cls: 'mycel-setting-warning',
      attr: { role: 'img', 'aria-label': t('pluginUi.needsAttention') },
    });
    setIcon(this.#warningEl, 'triangle-alert');
    this.#warningEl.hidden = true;
  }

  setValue(value: string | null): this {
    this.valueEl.textContent = value ?? '';
    return this;
  }

  setStatus(status: 'warning' | null): this {
    this.#warningEl.hidden = status !== 'warning';
    return this;
  }
}

/** Fortschrittsbalken 0–100 in `.setting-progress-bar`. */
export class ProgressBarComponent extends ValueComponent<number> {
  progressBar: HTMLElement;
  #lineEl: HTMLElement;
  #value = 0;

  constructor(containerEl: HTMLElement) {
    super();
    this.progressBar = createChild(containerEl, 'div', {
      cls: 'setting-progress-bar',
      attr: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' },
    });
    this.#lineEl = createChild(this.progressBar, 'div', 'setting-progress-bar-inner');
    this.setValue(0);
  }

  getValue(): number {
    return this.#value;
  }

  setValue(value: number): this {
    this.#value = Math.max(0, Math.min(100, value));
    this.#lineEl.style.width = `${this.#value}%`;
    this.progressBar.setAttribute('aria-valuenow', String(this.#value));
    return this;
  }
}
