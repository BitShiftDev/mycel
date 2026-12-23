import { t } from '@mycel/i18n';
import {
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  type AppDesign,
  type AppearanceSettings,
  type ColorTheme,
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
import { ColorThemeEditor } from './color-theme-editor';
import type { LanguageRow } from './language-row';
import type { ProfileRow } from './profile-row';
import { PRESET_THEMES, type PresetTheme } from './preset-themes';

export const APPEARANCE_TAB_ID = 'appearance';

const DESIGNS: readonly (readonly [AppDesign, string])[] = [
  ['mycel', t('appearance.designMycel')],
  ['classic', t('appearance.designClassic')],
];

const MODES: readonly (readonly [ThemeMode, string])[] = [
  ['system', t('appearance.modeSystem')],
  ['light', t('appearance.light')],
  ['dark', t('appearance.dark')],
];

const FONTS: readonly (readonly [FontKind, keyof AppearanceSettings, string, string])[] = [
  [
    'interface',
    'interfaceFontFamily',
    t('appearance.fontInterface'),
    t('appearance.fontInterfaceHint'),
  ],
  ['text', 'textFontFamily', t('appearance.fontText'), t('appearance.fontTextHint')],
  ['monospace', 'monospaceFontFamily', t('appearance.fontCode'), t('appearance.fontCodeHint')],
];

/** Trennt in der Auswahl eigene Farbthemes von Ordnernamen; ein Ordner kann keinen `/` enthalten. */
const COLOR_THEME_PREFIX = 'mycel/';

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Darstellung konnte nicht gespeichert werden:', error),
  );
}

/**
 * Tab „Darstellung“ im Einstellungsdialog (Bauplan 5, P3): Oberfläche, Farbschema, Akzentfarbe,
 * Schriften, Theme, eigene Farbthemes und CSS-Snippets. Reines DOM mit den Strukturklassen der
 * Einstellungen; zeichnet sich neu, solange er sichtbar ist und sich die Darstellung ändert.
 */
export class AppearanceSettingTab implements SettingTabContribution {
  readonly id = APPEARANCE_TAB_ID;
  readonly name = t('appearance.title');
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private subscription: Disposable | null = null;
  /** Offener Editor eines eigenen Farbthemes; er steht dann anstelle der Einstellungen. */
  private editor: ColorThemeEditor | null = null;

  constructor(
    document: Document,
    private readonly appearance: Appearance,
    /** Öffnet die Vorschauseite der Farbrollen; ohne sie fehlt die Zeile im Tab. */
    private readonly showColorRoles: (() => void) | null = null,
    /** Schalter „Myko anzeigen“; ohne ihn fehlt die Zeile im Tab. */
    private readonly mascot: MascotSetting | null = null,
    /** Bietet an, das Löschen eines Farbthemes zurückzunehmen. */
    private readonly offerUndo:
      ((message: string, undo: () => Promise<void>) => void) | null = null,
    /** Zeile „Sprache“; ohne sie, etwa im Browser, fehlt sie im Tab. */
    private readonly language: LanguageRow | null = null,
    /** Zeile „Profil“; ohne sie fehlt sie im Tab. */
    private readonly profile: ProfileRow | null = null,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-appearance-settings';
  }

  display(): void {
    // Immer bei der Übersicht beginnen; auch die Suche liest die Zeilen hier ab.
    this.leaveEditor();
    this.subscription ??= this.appearance.onCssChange(() => this.render());
    this.render();
  }

  hide(): void {
    this.subscription?.dispose();
    this.subscription = null;
    this.leaveEditor();
    this.containerEl.replaceChildren();
  }

  private leaveEditor(): void {
    if (!this.editor) return;
    this.editor = null;
    this.appearance.previewColorTheme(null);
    this.appearance.previewMode(null);
  }

  private openEditor(themeId: string, isNew: boolean): void {
    this.editor = new ColorThemeEditor({
      document: this.containerEl.ownerDocument,
      appearance: this.appearance,
      themeId,
      report,
      onBack: () => {
        this.leaveEditor();
        this.render();
        this.focus(`edit:${themeId}`);
      },
    });
    this.containerEl.replaceChildren(this.editor.containerEl);
    this.containerEl.parentElement?.scrollTo?.({ top: 0 });
    if (isNew) this.editor.focusName();
    else this.editor.containerEl.querySelector('button')?.focus();
  }

  private async createTheme(source?: ColorTheme): Promise<void> {
    const id = await this.appearance.createColorTheme(source);
    await this.appearance.whenIdle();
    if (this.subscription) this.openEditor(id, true);
  }

  private async editTheme(id: string): Promise<void> {
    await this.appearance.setColorTheme(id);
    // Erst wenn das CSS gilt, zeigen die Felder die richtigen Farben.
    await this.appearance.whenIdle();
    if (this.subscription) this.openEditor(id, false);
  }

  private async removeTheme(theme: ColorTheme): Promise<void> {
    const undo = await this.appearance.removeColorTheme(theme.id);
    this.offerUndo?.(t('appearance.themeDeleted', { name: theme.name }), undo);
  }

  private focus(key: string): void {
    const all = this.containerEl.querySelectorAll<HTMLElement>('[data-setting]');
    [...all].find((el) => el.getAttribute('data-setting') === key)?.focus();
  }

  private render(): void {
    if (this.editor) {
      // Von außen gelöscht oder abgewählt: Der Editor hätte nichts mehr zu bearbeiten.
      if (this.appearance.colorTheme) return this.editor.update();
      this.leaveEditor();
    }
    const { containerEl, appearance } = this;
    const settings = appearance.settings;
    const { configDir } = appearance.config;
    // Neuzeichnen ersetzt die Elemente; der Fokus springt danach zurück aufs gleiche Bedienelement.
    const focusedKey = containerEl.ownerDocument.activeElement?.getAttribute('data-setting');
    containerEl.replaceChildren();

    this.language?.render(containerEl);
    this.profile?.render(containerEl);

    const design = createSettingRow(containerEl, {
      name: t('appearance.design'),
      desc:
        settings.design === 'mycel' && settings.cssTheme
          ? t('appearance.designFromTheme')
          : t('appearance.designHint'),
    });
    addDropdown(design.controlEl, {
      entries: DESIGNS,
      value: settings.design,
      label: t('appearance.design'),
      onChange: (value) => report(appearance.setDesign(value as AppDesign)),
    }).setAttribute('data-setting', 'design');

    const mode = createSettingRow(containerEl, {
      name: t('appearance.mode'),
      desc: t('appearance.modeHint'),
    });
    addDropdown(mode.controlEl, {
      entries: MODES,
      value: settings.mode,
      label: t('appearance.mode'),
      onChange: (value) => report(appearance.setMode(value as ThemeMode)),
    }).setAttribute('data-setting', 'mode');

    const { colorTheme } = appearance;
    const accent = createSettingRow(containerEl, {
      name: t('appearance.accent'),
      desc: colorTheme
        ? PRESET_THEMES.some(({ id }) => id === colorTheme.id)
          ? t('appearance.accentFromPreset', { name: colorTheme.name })
          : t('appearance.accentFromTheme', { name: colorTheme.name })
        : settings.accentColor
          ? t('appearance.accentOwn')
          : t('appearance.accentDefault'),
    });
    if (!colorTheme) {
      const colorEl = accent.controlEl.ownerDocument.createElement('input');
      colorEl.type = 'color';
      colorEl.setAttribute('aria-label', t('appearance.accent'));
      colorEl.setAttribute('data-setting', 'accent');
      colorEl.value = this.appearance.accentColor();
      colorEl.addEventListener('change', () => report(appearance.setAccentColor(colorEl.value)));
      accent.controlEl.append(colorEl);
      if (settings.accentColor) {
        addButton(accent.controlEl, {
          text: t('appearance.reset'),
          label: t('appearance.resetAccent'),
          onClick: () => report(appearance.setAccentColor('')),
        });
      }
    }

    const size = createSettingRow(containerEl, {
      name: t('appearance.fontSize'),
      desc: t('appearance.fontSizeHint', { size: settings.baseFontSize }),
    });
    const sliderEl = size.controlEl.ownerDocument.createElement('input');
    sliderEl.type = 'range';
    sliderEl.className = 'slider';
    sliderEl.min = String(MIN_FONT_SIZE);
    sliderEl.max = String(MAX_FONT_SIZE);
    sliderEl.step = '1';
    sliderEl.value = String(settings.baseFontSize);
    sliderEl.setAttribute('aria-label', t('appearance.fontSize'));
    sliderEl.setAttribute('data-setting', 'font-size');
    sliderEl.addEventListener('input', () => {
      size.descEl.textContent = t('appearance.fontSizeHint', { size: sliderEl.value });
    });
    sliderEl.addEventListener('change', () =>
      report(appearance.setBaseFontSize(Number(sliderEl.value))),
    );
    size.controlEl.append(sliderEl);

    for (const [kind, key, name, desc] of FONTS) {
      const row = createSettingRow(containerEl, { name, desc });
      addTextInput(row.controlEl, {
        value: String(settings[key]),
        placeholder: t('appearance.themeDefault'),
        label: name,
        onChange: (value) => report(appearance.setFont(kind, value)),
      }).setAttribute('data-setting', `font-${kind}`);
    }

    const themes = appearance.themes();
    const colorThemes = appearance.colorThemes();
    const themeRow = createSettingRow(containerEl, {
      name: 'Theme',
      desc:
        themes.length === 0
          ? t('appearance.noThemes', { folder: configDir })
          : t('appearance.themesIn', { count: themes.length, folder: configDir }),
    });
    themeRow.settingEl.classList.add('setting-item-heading');
    const installed = themes.some((theme) => theme.name === settings.cssTheme);
    addDropdown(themeRow.controlEl, {
      entries: [
        ['', t('appearance.builtIn')],
        ...PRESET_THEMES.map((theme) => [`${COLOR_THEME_PREFIX}${theme.id}`, theme.name] as const),
        ...colorThemes.map(
          (theme) =>
            [
              `${COLOR_THEME_PREFIX}${theme.id}`,
              t('appearance.ownTheme', { name: theme.name }),
            ] as const,
        ),
        ...themes.map((theme) => [theme.name, theme.name] as const),
        // Ein gewähltes, aber fehlendes Theme bleibt sichtbar, statt still zu verschwinden.
        ...(settings.cssTheme && !installed
          ? [
              [
                settings.cssTheme,
                t('appearance.missingTheme', { name: settings.cssTheme }),
              ] as const,
            ]
          : []),
      ],
      value: colorTheme ? `${COLOR_THEME_PREFIX}${colorTheme.id}` : settings.cssTheme,
      label: 'Theme',
      onChange: (value) =>
        report(
          value.startsWith(COLOR_THEME_PREFIX)
            ? appearance.setColorTheme(value.slice(COLOR_THEME_PREFIX.length))
            : appearance.setTheme(value),
        ),
    }).setAttribute('data-setting', 'theme');
    addButton(themeRow.controlEl, {
      text: t('appearance.reload'),
      label: t('appearance.reloadHint'),
      onClick: () => report(appearance.reload()),
    });

    createSettingRow(containerEl, {
      name: t('appearance.presets'),
      desc: t('appearance.presetsHint'),
    });
    for (const theme of PRESET_THEMES) this.renderPreset(theme, theme.id === colorTheme?.id);

    const own = createSettingRow(containerEl, {
      name: t('appearance.ownThemes'),
      desc: t('appearance.ownThemesHint'),
    });
    addButton(own.controlEl, {
      text: t('appearance.newTheme'),
      onClick: () => report(this.createTheme()),
    }).setAttribute('data-setting', 'new-color-theme');
    for (const theme of colorThemes) this.renderColorTheme(theme, theme.id === colorTheme?.id);

    if (this.showColorRoles) {
      const show = this.showColorRoles;
      const roles = createSettingRow(containerEl, {
        name: t('appearance.colorRoles'),
        desc: t('appearance.colorRolesHint'),
      });
      addButton(roles.controlEl, {
        text: t('appearance.show'),
        label: t('appearance.showColorRoles'),
        onClick: show,
      });
    }

    if (this.mascot) {
      const mascot = this.mascot;
      const row = createSettingRow(containerEl, {
        name: t('appearance.showMyko'),
        desc: t('appearance.showMykoHint'),
      });
      addToggle(row.controlEl, {
        value: mascot.shown,
        label: t('appearance.showMyko'),
        onChange: (on) => mascot.setShown(on),
      }).setAttribute('data-setting', 'mascot');
    }

    const snippets = appearance.snippets();
    createSettingRow(containerEl, {
      name: t('appearance.snippets'),
      desc:
        snippets.length === 0
          ? t('appearance.noSnippets', { folder: configDir })
          : t('appearance.snippetsHint', { folder: configDir }),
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

    if (focusedKey) this.focus(focusedKey);
  }

  /** Eine Zeile je mitgeliefertem Farbtheme, mit Farbproben des geltenden Farbschemas. */
  private renderPreset(theme: PresetTheme, active: boolean): void {
    const { settingEl, controlEl } = createSettingRow(this.containerEl, {
      name: theme.name,
      desc: active ? t('appearance.presetInUse', { description: theme.desc }) : theme.desc,
    });
    settingEl.classList.add('mycel-color-theme');
    const colors = theme[this.appearance.isDark ? 'dark' : 'light'];
    const swatchesEl = controlEl.ownerDocument.createElement('div');
    swatchesEl.className = 'mycel-color-theme-swatches';
    swatchesEl.setAttribute('aria-hidden', 'true');
    for (const key of ['navBackground', 'background', 'accent', 'text'] as const) {
      const swatchEl = controlEl.ownerDocument.createElement('span');
      swatchEl.style.backgroundColor = colors[key] ?? '';
      swatchesEl.append(swatchEl);
    }
    controlEl.append(swatchesEl);
    const add = this.themeActions(controlEl, theme);
    if (!active)
      add(t('appearance.use'), t('appearance.useNamed', { name: theme.name }), 'use', () =>
        this.appearance.setColorTheme(theme.id),
      );
    add(
      t('appearance.customize'),
      t('appearance.customizeNamed', { name: theme.name }),
      'copy',
      () => this.createTheme(theme),
    );
  }

  private themeActions(controlEl: HTMLElement, theme: ColorTheme) {
    return (text: string, label: string, action: string, run: () => Promise<void>) =>
      addButton(controlEl, {
        text,
        label,
        onClick: () => report(run()),
      }).setAttribute('data-setting', `${action}:${theme.id}`);
  }

  /** Eine Zeile je eigenem Farbtheme: verwenden, bearbeiten, kopieren, löschen. */
  private renderColorTheme(theme: ColorTheme, active: boolean): void {
    const { settingEl, controlEl } = createSettingRow(this.containerEl, {
      name: theme.name,
      desc: active ? t('appearance.inUse') : '',
    });
    settingEl.classList.add('mycel-color-theme');
    const add = this.themeActions(controlEl, theme);
    if (!active)
      add(t('appearance.use'), t('appearance.useNamed', { name: theme.name }), 'use', () =>
        this.appearance.setColorTheme(theme.id),
      );
    add(t('appearance.edit'), t('appearance.editNamed', { name: theme.name }), 'edit', () =>
      this.editTheme(theme.id),
    );
    add(
      t('appearance.duplicate'),
      t('appearance.duplicateNamed', { name: theme.name }),
      'copy',
      () => this.createTheme(theme),
    );
    add(t('common.delete'), t('appearance.deleteNamed', { name: theme.name }), 'delete', () =>
      this.removeTheme(theme),
    );
  }
}
