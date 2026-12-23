import { normalizeHexColor, type ColorTheme, type ColorThemeKey } from '@mycel/core';
import { formatNumber, t } from '@mycel/i18n';
import { addButton, addTextInput, createSettingRow } from '../settings/setting-row';
import { contrastRatio, rgbToHex } from './accent-color';
import type { Appearance } from './appearance';
import { COLOR_THEME_FIELDS, type ColorThemeField } from './color-theme-fields';

/** Mindestkontrast für Text nach WCAG AA. */
const MIN_CONTRAST = 4.5;

const oneDecimal = (value: number) =>
  formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const SCHEMES = [
  ['light', t('appearance.light')],
  ['dark', t('appearance.dark')],
] as const;

export interface ColorThemeEditorOptions {
  readonly document: Document;
  readonly appearance: Appearance;
  readonly themeId: string;
  /** Zurück zur Liste der Themes. */
  readonly onBack: () => void;
  readonly report: (action: Promise<void>) => void;
}

interface FieldElements {
  readonly field: ColorThemeField;
  readonly colorEl: HTMLInputElement;
  readonly hexEl: HTMLInputElement;
  readonly resetEl: HTMLButtonElement;
  readonly warningEl: HTMLElement;
}

/**
 * Liest die Farbe einer Rolle, wie sie gerade gilt, als `#rrggbb`. Rollen dürfen `color-mix()` und
 * Durchsichtigkeit enthalten: Ein Probeelement liefert den berechneten Wert, eine Zeichenfläche
 * legt ihn über den Hintergrund. Ohne Zeichenfläche (Unit-Tests) gibt es `null`.
 */
function roleReader(document: Document): {
  read: (role: string) => string | null;
  done: () => void;
} {
  const probe = document.createElement('div');
  probe.hidden = true;
  document.body.append(probe);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext?.('2d', { willReadFrequently: true });
  const computed = (role: string) => {
    probe.style.color = `var(${role})`;
    return document.defaultView?.getComputedStyle(probe).color ?? '';
  };
  return {
    read: (role) => {
      const color = context ? computed(role) : '';
      if (!context || !color) return null;
      for (const layer of [computed('--background-primary'), color]) {
        context.fillStyle = layer;
        context.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
      return rgbToHex([r, g, b]);
    },
    done: () => probe.remove(),
  };
}

/**
 * Editor eines eigenen Farbthemes im Tab „Darstellung“: Name, helles und dunkles Farbschema und ein
 * Farbfeld je Bereich. Er bearbeitet das geltende Theme, die App dahinter ist die Vorschau. Beim
 * Speichern baut er sich nicht neu auf, sondern gleicht die Felder ab; sonst verlöre ein Klick, der
 * gerade ein Feld verlässt, sein Ziel.
 */
export class ColorThemeEditor {
  readonly containerEl: HTMLElement;
  private readonly appearance: Appearance;
  private readonly nameEl: HTMLInputElement;
  private readonly schemeEls: readonly (readonly ['light' | 'dark', HTMLButtonElement])[];
  private readonly fields: readonly FieldElements[];

  constructor(private readonly options: ColorThemeEditorOptions) {
    const { document, appearance } = options;
    this.appearance = appearance;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'mycel-color-theme-editor';

    const titlebarEl = document.createElement('div');
    titlebarEl.className = 'mycel-setting-titlebar';
    addButton(titlebarEl, {
      text: t('common.back'),
      label: t('colorThemes.backToAppearance'),
      onClick: options.onBack,
    }).classList.add('mycel-setting-back');
    const titleEl = document.createElement('div');
    titleEl.className = 'setting-page-title';
    titleEl.textContent = t('colorThemes.title');
    titlebarEl.append(titleEl);
    this.containerEl.append(titlebarEl);

    const name = createSettingRow(this.containerEl, {
      name: t('properties.name'),
      desc: t('colorThemes.nameHint'),
    });
    this.nameEl = addTextInput(name.controlEl, {
      value: '',
      placeholder: t('colorThemes.nameLabel'),
      label: t('colorThemes.nameLabel'),
      onChange: (value) => this.rename(value),
    });

    const scheme = createSettingRow(this.containerEl, {
      name: t('colorThemes.colorsFor'),
      desc: t('colorThemes.colorsForHint'),
    });
    scheme.controlEl.setAttribute('role', 'group');
    scheme.controlEl.setAttribute('aria-label', t('colorThemes.colorsFor'));
    this.schemeEls = SCHEMES.map(([id, text]) => {
      const buttonEl = addButton(scheme.controlEl, {
        text,
        onClick: () => appearance.previewMode(id),
      });
      return [id, buttonEl] as const;
    });

    this.fields = COLOR_THEME_FIELDS.flatMap((group) => {
      createSettingRow(this.containerEl, {
        name: group.title,
        desc: group.desc ?? '',
        heading: true,
      });
      return group.fields.map((field) => this.addField(field));
    });
    this.update();
  }

  /** Setzt den Fokus in den Namen, etwa bei einem neuen Theme. */
  focusName(): void {
    this.nameEl.focus();
    this.nameEl.select();
  }

  /** Gleicht alle Felder mit dem gespeicherten Theme und dem gezeigten Farbschema ab. */
  update(): void {
    const theme = this.theme;
    if (!theme) return;
    const { activeElement } = this.options.document;
    if (activeElement !== this.nameEl) this.nameEl.value = theme.name;
    for (const [id, buttonEl] of this.schemeEls) {
      const active = id === this.scheme;
      buttonEl.classList.toggle('mod-cta', active);
      buttonEl.setAttribute('aria-pressed', String(active));
    }
    this.syncFields();
  }

  private get theme(): ColorTheme | undefined {
    return this.appearance.colorThemes().find((theme) => theme.id === this.options.themeId);
  }

  private get scheme(): 'light' | 'dark' {
    return this.appearance.isDark ? 'dark' : 'light';
  }

  private addField(field: ColorThemeField): FieldElements {
    const { document } = this.options;
    const row = createSettingRow(this.containerEl, { name: field.name, desc: field.desc });
    const warningEl = document.createElement('div');
    warningEl.className = 'mycel-color-theme-warning';
    warningEl.hidden = true;
    row.descEl.after(warningEl);

    const resetEl = addButton(row.controlEl, {
      text: t('appearance.reset'),
      label: t('colorThemes.resetNamed', { name: field.name }),
      onClick: () => {
        // Der Knopf verschwindet gleich; der Fokus bleibt in der Zeile.
        colorEl.focus();
        this.save(field.key, null);
      },
    });
    const hexEl = addTextInput(row.controlEl, {
      value: '',
      placeholder: '#rrggbb',
      label: t('colorThemes.hexNamed', { name: field.name }),
      onChange: (value) => {
        const text = value.trim();
        const color = normalizeHexColor(text.startsWith('#') ? text : `#${text}`);
        if (color) this.save(field.key, color);
        else this.syncFields();
      },
    });
    hexEl.classList.add('mycel-color-theme-hex');
    const colorEl = document.createElement('input');
    colorEl.type = 'color';
    colorEl.setAttribute('aria-label', field.name);
    colorEl.setAttribute('data-color', field.key);
    colorEl.addEventListener('input', () => {
      const next = this.withColor(field.key, colorEl.value);
      if (!next) return;
      this.appearance.previewColorTheme(next);
      this.syncFields(next);
    });
    colorEl.addEventListener('change', () => this.save(field.key, colorEl.value));
    row.controlEl.append(colorEl);
    return { field, colorEl, hexEl, resetEl, warningEl };
  }

  private rename(value: string): void {
    const theme = this.theme;
    const name = value.trim();
    if (!theme) return;
    // Ohne Namen wäre das Theme in der Liste nicht zu finden; der alte bleibt.
    if (!name) this.nameEl.value = theme.name;
    else this.options.report(this.appearance.saveColorTheme({ ...theme, name }));
  }

  private withColor(key: ColorThemeKey, color: string | null): ColorTheme | null {
    const theme = this.theme;
    if (!theme) return null;
    const { [key]: _previous, ...others } = theme[this.scheme];
    return { ...theme, [this.scheme]: color ? { ...others, [key]: color } : others };
  }

  private save(key: ColorThemeKey, color: string | null): void {
    const next = this.withColor(key, color);
    if (next) this.options.report(this.appearance.saveColorTheme(next));
  }

  /** Trägt geltende Farben, Knöpfe zum Zurücksetzen und Hinweise zum Kontrast ein. */
  private syncFields(theme: ColorTheme | undefined = this.theme): void {
    if (!theme) return;
    const own = theme[this.scheme];
    const reader = roleReader(this.options.document);
    const shown = new Map<ColorThemeKey, string>();
    for (const { field } of this.fields) {
      const color = own[field.key] ?? reader.read(field.role);
      if (color) shown.set(field.key, color);
    }
    reader.done();
    for (const { field, colorEl, hexEl, resetEl, warningEl } of this.fields) {
      const color = shown.get(field.key) ?? '';
      if (color && colorEl.value !== color) colorEl.value = color;
      hexEl.value = color;
      resetEl.hidden = own[field.key] === undefined;
      const surface = field.on && shown.get(field.on);
      const contrast = surface ? contrastRatio(color, surface) : null;
      warningEl.hidden = contrast === null || contrast >= MIN_CONTRAST;
      warningEl.textContent = warningEl.hidden
        ? ''
        : t('colorThemes.lowContrast', {
            contrast: oneDecimal(contrast!),
            minimum: oneDecimal(MIN_CONTRAST),
          });
    }
  }
}
