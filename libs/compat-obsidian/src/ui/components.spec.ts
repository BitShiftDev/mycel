// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { ColorComponent, hexToRgb, hslToRgb, rgbToHsl, SearchComponent } from './components';
import { ConfirmationModal } from './confirmation-modal';
import { Modal } from './modal';
import { Setting } from './setting';
import { SettingGroup, SettingPage } from './setting-group';

let app: App;
let containerEl: HTMLElement;

beforeEach(() => {
  app = new App(
    new Workbench({
      document,
      vault: new MemoryVaultAdapter({}),
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
    }),
  );
  containerEl = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  document.querySelector('.modal-container')?.remove();
  document.body.replaceChildren();
});

describe('ColorComponent', () => {
  it('reads the value as hex, RGB and HSL and reports changes', () => {
    const onChange = vi.fn();
    const color = new ColorComponent(containerEl).setValue('#336699').onChange(onChange);
    expect(color.getValueRgb()).toEqual({ r: 0x33, g: 0x66, b: 0x99 });
    expect(color.getValueHsl()).toEqual({ h: 210, s: 50, l: 40 });

    color.colorPickerEl.value = '#ff0000';
    color.colorPickerEl.dispatchEvent(new Event('input'));
    expect(onChange).toHaveBeenCalledWith('#ff0000');
  });

  it('converts short hex and greys', () => {
    expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(rgbToHsl({ r: 128, g: 128, b: 128 })).toEqual({ h: 0, s: 0, l: 50 });
  });
});

describe('SearchComponent', () => {
  it('shows the clear button only with text and clears on click', () => {
    const onChange = vi.fn();
    const search = new SearchComponent(containerEl).onChange(onChange);
    expect(search.inputEl.parentElement?.className).toBe('search-input-container');
    expect(search.clearButtonEl.hidden).toBe(true);

    search.setValue('tag');
    expect(search.clearButtonEl.hidden).toBe(false);
    search.clearButtonEl.click();
    expect(search.getValue()).toBe('');
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(search.clearButtonEl.hidden).toBe(true);
  });
});

describe('Setting', () => {
  it('adds the controls that used to be missing', () => {
    const sample = vi.fn();
    new Setting(containerEl)
      .addSearch((search) => search.setPlaceholder('Suchen'))
      .addColorPicker((color) => color.setValue('#000000'))
      .addMomentFormat((format) => {
        format.setDefaultFormat('YYYY');
        sample(format.sampleEl.textContent);
      })
      .addProgressBar((bar) => bar.setValue(140));
    expect(containerEl.querySelector('input[type="search"]')).not.toBeNull();
    expect(containerEl.querySelector('input[type="color"]')).not.toBeNull();
    expect(sample).toHaveBeenCalledWith(String(new Date().getFullYear()));
    expect(containerEl.querySelector('.setting-progress-bar')?.getAttribute('aria-valuenow')).toBe(
      '100',
    );
  });

  it('blendet mit setVisibility die ganze Zeile aus und wieder ein', () => {
    const setting = new Setting(containerEl).setVisibility(false);
    expect(setting.settingEl.style.display).toBe('none');
    expect(setting.setVisibility(true).settingEl.style.display).toBe('');
  });

  it('macht mit setNavigable die ganze Zeile zum Weg auf eine Unterseite', () => {
    const open = vi.fn();
    const setting = new Setting(document.createElement('div')).setNavigable(open);
    expect(setting.settingEl.classList.contains('mod-navigable')).toBe(true);
    setting.nameEl.click();
    expect(open).toHaveBeenCalledOnce();
    const button = setting.controlEl.appendChild(document.createElement('button'));
    button.click();
    expect(open).toHaveBeenCalledOnce();
  });
});

describe('SettingGroup and SettingPage', () => {
  it('collects settings under a heading', () => {
    const group = new SettingGroup(containerEl)
      .setHeading('Allgemein')
      .addSetting((setting) => setting.setName('Eins'))
      .addSetting((setting) => setting.setName('Zwei'));
    expect(containerEl.querySelector('.setting-item-heading')?.textContent).toBe('Allgemein');
    expect(
      [...group.listEl.querySelectorAll('.setting-item-name')].map((el) => el.textContent),
    ).toEqual(['Eins', 'Zwei']);
  });

  it('lets plugins derive their own settings pages', () => {
    class Page extends SettingPage {
      display(): void {
        this.containerEl.textContent = 'Inhalt';
      }
    }
    const page = new Page();
    page.display();
    expect(page.rootEl.contains(page.containerEl)).toBe(true);
    page.hide();
    expect(page.containerEl.textContent).toBe('');
  });

  it('gibt den Platz für Knöpfe in der Überschrift heraus', () => {
    const el = document.createElement('div');
    const group = new SettingGroup(el).setHeading('Verbindungen');
    expect(el.contains(group.controlEl)).toBe(true);
    expect(group.controlEl.className).toBe('setting-item-control');
  });
});

describe('Modal', () => {
  it('dunkelt den Hintergrund mit setDimBackground ab oder nicht', () => {
    const modal = new Modal(app);
    expect(modal.containerEl.classList.contains('mod-dim')).toBe(true);
    expect(modal.setDimBackground(false).containerEl.classList.contains('mod-dim')).toBe(false);
    modal.setDimBackground(true);
    expect(modal.containerEl.classList.contains('mod-dim')).toBe(true);
  });
});

describe('ConfirmationModal', () => {
  it('closes after a button unless its handler returns true', async () => {
    let keepOpen = true;
    const confirmed = vi.fn(() => keepOpen);
    const modal = new ConfirmationModal(app)
      .addButton((button) => button.setButtonText('Löschen').setWarning().onClick(confirmed))
      .addCancelButton();
    modal.setTitle('Wirklich?');
    modal.open();

    const [ok, cancel] = modal.buttonContainerEl.querySelectorAll('button');
    expect(cancel?.textContent).toBe('Abbrechen');
    ok?.click();
    await vi.waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
    expect(document.querySelector('.modal.mod-confirmation')).not.toBeNull();

    keepOpen = false;
    ok?.click();
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-confirmation')).toBeNull());
  });
});

describe('ColorComponent.setValueHsl', () => {
  it('rechnet HSL in RGB um, hin und zurück', () => {
    expect(hslToRgb({ h: 0, s: 100, l: 50 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hslToRgb({ h: 210, s: 50, l: 40 })).toEqual({ r: 51, g: 102, b: 153 });
    expect(hslToRgb({ h: -120, s: 150, l: 50 })).toEqual({ r: 0, g: 0, b: 255 });
    expect(rgbToHsl(hslToRgb({ h: 210, s: 50, l: 40 }))).toEqual({ h: 210, s: 50, l: 40 });
  });

  it('setzt die Farbe als Hex', () => {
    const color = new ColorComponent(document.createElement('div'));
    color.setValueHsl({ h: 0, s: 0, l: 100 });
    expect(color.getValue()).toBe('#ffffff');
  });
});
