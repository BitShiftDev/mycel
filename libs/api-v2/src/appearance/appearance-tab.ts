import {
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  type AppDesign,
  type AppearanceSettings,
  type ThemeMode,
} from '@mycel/core';
import type { Disposable } from '../lifecycle/disposable';
import type { MascotSetting } from '../mascot/mascot';
import {
  addButton,
  addDropdown,
  addTextInput,
  addToggle,
  createSettingRow,
} from '../settings/setting-row';
import type { SettingTabContribution } from '../workbench/workbench';
import type { Appearance, FontKind } from './appearance';

export const APPEARANCE_TAB_ID = 'appearance';

const DESIGNS: readonly (readonly [AppDesign, string])[] = [
  ['mycel', 'Mycel (neu)'],
  ['classic', 'Klassisch'],
];

const MODES: readonly (readonly [ThemeMode, string])[] = [
  ['system', 'Wie das System'],
  ['light', 'Hell'],
  ['dark', 'Dunkel'],
];

const FONTS: readonly (readonly [FontKind, keyof AppearanceSettings, string, string])[] = [
  ['interface', 'interfaceFontFamily', 'Schrift der Oberfläche', 'Menüs, Seitenleisten, Dialoge'],
  ['text', 'textFontFamily', 'Schrift des Texts', 'Editor und Leseansicht'],
  ['monospace', 'monospaceFontFamily', 'Schrift für Code', 'Codeblöcke und Inline-Code'],
];

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Darstellung konnte nicht gespeichert werden:', error),
  );
}

/**
 * Tab „Darstellung“ im Einstellungsdialog (Bauplan 5, P3): Oberfläche, Farbschema, Akzentfarbe, Schriften,
 * Theme und CSS-Snippets. Reines DOM mit den Strukturklassen der Einstellungen; zeichnet sich neu,
 * solange er sichtbar ist und sich die Darstellung ändert.
 */
export class AppearanceSettingTab implements SettingTabContribution {
  readonly id = APPEARANCE_TAB_ID;
  readonly name = 'Darstellung';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private subscription: Disposable | null = null;

  constructor(
    document: Document,
    private readonly appearance: Appearance,
    /** Öffnet die Vorschauseite der Farbrollen; ohne sie fehlt die Zeile im Tab. */
    private readonly showColorRoles: (() => void) | null = null,
    /** Schalter „Myko anzeigen“; ohne ihn fehlt die Zeile im Tab. */
    private readonly mascot: MascotSetting | null = null,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-appearance-settings';
  }

  display(): void {
    this.subscription ??= this.appearance.onCssChange(() => this.render());
    this.render();
  }

  hide(): void {
    this.subscription?.dispose();
    this.subscription = null;
    this.containerEl.replaceChildren();
  }

  private render(): void {
    const { containerEl, appearance } = this;
    const settings = appearance.settings;
    const { configDir } = appearance.config;
    // Neuzeichnen ersetzt die Elemente; der Fokus springt danach zurück aufs gleiche Bedienelement.
    const focusedKey = containerEl.ownerDocument.activeElement?.getAttribute('data-setting');
    containerEl.replaceChildren();

    const design = createSettingRow(containerEl, {
      name: 'Oberfläche',
      desc:
        settings.design === 'mycel' && settings.cssTheme
          ? 'Farben und Schriften kommen gerade vom gewählten Theme.'
          : '„Mycel“ hat eigene Farben und Schriften und wächst mit jeder Version. „Klassisch“ sieht aus wie bisher.',
    });
    addDropdown(design.controlEl, {
      entries: DESIGNS,
      value: settings.design,
      label: 'Oberfläche',
      onChange: (value) => report(appearance.setDesign(value as AppDesign)),
    }).setAttribute('data-setting', 'design');

    const mode = createSettingRow(containerEl, {
      name: 'Farbschema',
      desc: 'Hell, dunkel oder passend zum Betriebssystem.',
    });
    addDropdown(mode.controlEl, {
      entries: MODES,
      value: settings.mode,
      label: 'Farbschema',
      onChange: (value) => report(appearance.setMode(value as ThemeMode)),
    }).setAttribute('data-setting', 'mode');

    const accent = createSettingRow(containerEl, {
      name: 'Akzentfarbe',
      desc: settings.accentColor
        ? 'Eigene Farbe für Links, Schalter und Markierungen.'
        : 'Die Farbe des Themes. Eine eigene Farbe ersetzt sie in hell und dunkel.',
    });
    const colorEl = accent.controlEl.ownerDocument.createElement('input');
    colorEl.type = 'color';
    colorEl.setAttribute('aria-label', 'Akzentfarbe');
    colorEl.setAttribute('data-setting', 'accent');
    colorEl.value = this.appearance.accentColor();
    colorEl.addEventListener('change', () => report(appearance.setAccentColor(colorEl.value)));
    accent.controlEl.append(colorEl);
    if (settings.accentColor) {
      addButton(accent.controlEl, {
        text: 'Zurücksetzen',
        label: 'Akzentfarbe des Themes verwenden',
        onClick: () => report(appearance.setAccentColor('')),
      });
    }

    const size = createSettingRow(containerEl, {
      name: 'Schriftgröße',
      desc: `${settings.baseFontSize} px im Editor und in der Leseansicht.`,
    });
    const sliderEl = size.controlEl.ownerDocument.createElement('input');
    sliderEl.type = 'range';
    sliderEl.className = 'slider';
    sliderEl.min = String(MIN_FONT_SIZE);
    sliderEl.max = String(MAX_FONT_SIZE);
    sliderEl.step = '1';
    sliderEl.value = String(settings.baseFontSize);
    sliderEl.setAttribute('aria-label', 'Schriftgröße');
    sliderEl.setAttribute('data-setting', 'font-size');
    sliderEl.addEventListener('input', () => {
      size.descEl.textContent = `${sliderEl.value} px im Editor und in der Leseansicht.`;
    });
    sliderEl.addEventListener('change', () =>
      report(appearance.setBaseFontSize(Number(sliderEl.value))),
    );
    size.controlEl.append(sliderEl);

    for (const [kind, key, name, desc] of FONTS) {
      const row = createSettingRow(containerEl, { name, desc });
      addTextInput(row.controlEl, {
        value: String(settings[key]),
        placeholder: 'Standard des Themes',
        label: name,
        onChange: (value) => report(appearance.setFont(kind, value)),
      }).setAttribute('data-setting', `font-${kind}`);
    }

    const themes = appearance.themes();
    const themeRow = createSettingRow(containerEl, {
      name: 'Theme',
      desc:
        themes.length === 0
          ? `Im Ordner ${configDir}/themes liegen keine Themes.`
          : `${themes.length === 1 ? 'Ein Theme' : `${themes.length} Themes`} im Ordner ${configDir}/themes.`,
    });
    themeRow.settingEl.classList.add('setting-item-heading');
    const installed = themes.some((theme) => theme.name === settings.cssTheme);
    addDropdown(themeRow.controlEl, {
      entries: [
        ['', 'Eingebaut'],
        ...themes.map((theme) => [theme.name, theme.name] as const),
        // Ein gewähltes, aber fehlendes Theme bleibt sichtbar, statt still zu verschwinden.
        ...(settings.cssTheme && !installed
          ? [[settings.cssTheme, `${settings.cssTheme} (fehlt)`] as const]
          : []),
      ],
      value: settings.cssTheme,
      label: 'Theme',
      onChange: (value) => report(appearance.setTheme(value)),
    }).setAttribute('data-setting', 'theme');
    addButton(themeRow.controlEl, {
      text: 'Neu laden',
      label: 'Themes und Snippets neu einlesen',
      onClick: () => report(appearance.reload()),
    });

    if (this.showColorRoles) {
      const show = this.showColorRoles;
      const roles = createSettingRow(containerEl, {
        name: 'Farbrollen',
        desc: 'Alle Farben, die Themes und Snippets setzen können, mit ihrem aktuellen Wert.',
      });
      addButton(roles.controlEl, {
        text: 'Anzeigen',
        label: 'Vorschauseite der Farbrollen öffnen',
        onClick: show,
      });
    }

    if (this.mascot) {
      const mascot = this.mascot;
      const row = createSettingRow(containerEl, {
        name: 'Myko anzeigen',
        desc: 'Das Maskottchen in leeren Tabs, bei leeren Suchergebnissen und neben Fehlern. Gilt für alle Vaults auf diesem Gerät.',
      });
      addToggle(row.controlEl, {
        value: mascot.shown,
        label: 'Myko anzeigen',
        onChange: (on) => mascot.setShown(on),
      }).setAttribute('data-setting', 'mascot');
    }

    const snippets = appearance.snippets();
    createSettingRow(containerEl, {
      name: 'CSS-Snippets',
      desc:
        snippets.length === 0
          ? `Im Ordner ${configDir}/snippets liegen keine CSS-Dateien.`
          : `Eigene CSS-Dateien aus ${configDir}/snippets, nach dem Theme geladen.`,
      heading: true,
    });
    const enabled = new Set(settings.enabledCssSnippets);
    for (const name of snippets) {
      const row = createSettingRow(containerEl, { name, desc: `${name}.css` });
      addToggle(row.controlEl, {
        value: enabled.has(name),
        label: `Snippet ${name}`,
        onChange: (on) => report(appearance.setSnippetEnabled(name, on)),
      }).setAttribute('data-setting', `snippet:${name}`);
    }

    if (focusedKey) {
      const all = containerEl.querySelectorAll<HTMLElement>('[data-setting]');
      [...all].find((el) => el.getAttribute('data-setting') === focusedKey)?.focus();
    }
  }
}
