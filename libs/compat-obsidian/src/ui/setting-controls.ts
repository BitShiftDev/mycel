/**
 * Bedienelemente für `control` in deklarativen Einstellungen: Wert lesen, prüfen, speichern
 * (Bauplan 6.2, Stufe 1).
 */
import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { createChild } from '../dom/create-element';
import type { TFile, TFolder } from '../vault/files';
import { AbstractInputSuggest } from './abstract-input-suggest';
import { SliderComponent } from './components';
import { SecretComponent } from './secret-component';
import type { Setting } from './setting';
import type {
  SettingControl,
  SettingFileControl,
  SettingFolderControl,
} from './setting-definitions';

/** Was ein Bedienelement vom Tab braucht. */
export interface ControlHost {
  readonly app: App;
  getControlValue(key: string): unknown;
  setControlValue(key: string, value: unknown): void | Promise<void>;
  refreshDomState(): void;
}

/**
 * Baut das Bedienelement in die Zeile. Änderungen gelten sofort; eine Meldung aus `validate`
 * steht unter der Beschreibung und verhindert das Speichern. Liefert das Aufräumen.
 */
export function bindControl(
  host: ControlHost,
  setting: Setting,
  control: SettingControl,
): (() => void) | undefined {
  // Nur die letzte Eingabe zählt, falls `validate` asynchron ist.
  let latest = 0;
  const validate = control.validate as
    ((value: unknown) => string | void | Promise<string | void>) | undefined;

  const fail = (error: unknown) => {
    console.error(`Einstellung "${control.key}" ließ sich nicht speichern:`, error);
    setting.setErrorMessage(t('pluginUi.notSaved', { reason: String(error) }));
  };
  const apply = (value: unknown, message: string | void, save: boolean) => {
    setting.setErrorMessage(message || null);
    if (message || !save) return;
    const saved = host.setControlValue(control.key, value);
    if (saved instanceof Promise) saved.then(() => host.refreshDomState(), fail);
    else host.refreshDomState();
  };
  const check = (value: unknown, save: boolean) => {
    const generation = ++latest;
    try {
      const result = validate?.(value);
      if (!(result instanceof Promise)) return apply(value, result, save);
      result.then(
        (message) => {
          if (generation === latest) apply(value, message, save);
        },
        (error: unknown) => fail(error),
      );
    } catch (error) {
      fail(error);
    }
  };
  const commit = (value: unknown) => check(value, true);

  const stored: unknown = host.getControlValue(control.key) ?? control.defaultValue;
  const text = stored === undefined || stored === null ? '' : String(stored);
  let current: unknown = text;
  let cleanup: (() => void) | undefined;

  switch (control.type) {
    case 'toggle':
      current = Boolean(stored);
      setting.addToggle((toggle) => toggle.setValue(Boolean(stored)).onChange(commit));
      break;
    case 'dropdown':
      setting.addDropdown((dropdown) =>
        dropdown.addOptions(control.options).setValue(text).onChange(commit),
      );
      break;
    case 'text':
      setting.addText((input) => {
        if (control.placeholder) input.setPlaceholder(control.placeholder);
        input.setValue(text).onChange(commit);
      });
      break;
    case 'textarea':
      setting.addTextArea((input) => {
        if (control.placeholder) input.setPlaceholder(control.placeholder);
        if (control.rows) input.inputEl.rows = control.rows;
        input.setValue(text).onChange(commit);
      });
      break;
    case 'number': {
      const fallback = control.defaultValue ?? 0;
      current = typeof stored === 'number' ? stored : fallback;
      setting.addText((input) => {
        const { inputEl } = input;
        inputEl.type = 'number';
        if (control.min !== undefined) inputEl.min = String(control.min);
        if (control.max !== undefined) inputEl.max = String(control.max);
        if (control.step !== undefined) inputEl.step = String(control.step);
        if (control.placeholder) input.setPlaceholder(control.placeholder);
        input.setValue(text).onChange((value) => {
          const number = Number(value);
          commit(value.trim() !== '' && Number.isFinite(number) ? number : fallback);
        });
      });
      break;
    }
    case 'slider': {
      const value = typeof stored === 'number' ? stored : control.min;
      current = value;
      const format = control.displayFormat ?? String;
      const valueEl = createChild(setting.controlEl, 'span', 'mycel-slider-value');
      const show = (slider: SliderComponent) => {
        valueEl.textContent = format(slider.getValue());
        valueEl.hidden = valueEl.textContent === '';
      };
      setting.addSlider((slider) => {
        slider.setLimits(control.min, control.max, control.step);
        slider.setDisplayFormat(format).setValue(value).onChange(commit);
        slider.sliderEl.addEventListener('input', () => show(slider));
        show(slider);
      });
      break;
    }
    case 'color':
      setting.addColorPicker((picker) => picker.setValue(text).onChange(commit));
      break;
    case 'secret':
      setting.addComponent((containerEl) =>
        new SecretComponent(host.app, containerEl)
          .setValue(text)
          .onChange((value) => commit(value ?? '')),
      );
      break;
    case 'file':
    case 'folder':
      setting.addText((input) => {
        if (control.placeholder) input.setPlaceholder(control.placeholder);
        input.setValue(text).onChange(commit);
        const suggest = new PathSuggest(host.app, input.inputEl, control);
        suggest.onSelect((entry) => {
          suggest.setValue(entry.path);
          commit(entry.path);
        });
        cleanup = () => suggest.close();
      });
      break;
  }

  // Gespeicherte Werte aus älteren Versionen dürfen ungültig sein: melden, nicht ändern.
  if (validate) check(current, false);
  return cleanup;
}

/** Vorschläge aus dem Vault für `file` und `folder`. */
class PathSuggest extends AbstractInputSuggest<TFile | TFolder> {
  constructor(
    app: App,
    inputEl: HTMLInputElement,
    private readonly control: SettingFileControl | SettingFolderControl,
  ) {
    super(app, inputEl);
  }

  protected getSuggestions(query: string): (TFile | TFolder)[] {
    const { control } = this;
    const { vault } = this.app;
    const entries: (TFile | TFolder)[] =
      control.type === 'file'
        ? vault.getFiles().filter((file) => control.filter?.(file) ?? true)
        : vault
            .getAllFolders(control.includeRoot ?? false)
            .filter((folder) => control.filter?.(folder) ?? true);
    const needle = query.toLowerCase();
    // Steht schon ein gültiger Pfad im Feld, zeigt die Liste alle: So lässt sich wechseln.
    const all = entries.some((entry) => entry.path === query);
    return entries
      .filter((entry) => all || entry.path.toLowerCase().includes(needle))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  renderSuggestion(entry: TFile | TFolder, el: HTMLElement): void {
    el.textContent = entry.path === '/' || entry.path === '' ? t('pluginUi.vaultRoot') : entry.path;
  }
}
