import type { ColorThemeKey } from '@mycel/core';
import { t } from '@mycel/i18n';

export interface ColorThemeField {
  readonly key: ColorThemeKey;
  readonly name: string;
  readonly desc: string;
  /** Rolle, deren geltenden Wert das Feld zeigt, solange der Nutzer keine Farbe gewählt hat. */
  readonly role: string;
  /** Fläche, auf der diese Schrift steht; darauf prüft der Editor den Kontrast. */
  readonly on?: ColorThemeKey;
}

export interface ColorThemeFieldGroup {
  readonly title: string;
  readonly desc?: string;
  readonly fields: readonly ColorThemeField[];
}

/** Farbfelder des Theme-Editors in der Reihenfolge, in der man sie an der App abliest. */
export const COLOR_THEME_FIELDS: readonly ColorThemeFieldGroup[] = [
  {
    title: t('colorThemes.surfaces'),
    fields: [
      {
        key: 'background',
        name: t('colorThemes.background'),
        desc: t('colorThemes.backgroundHint'),
        role: '--background-primary',
      },
      {
        key: 'frame',
        name: t('colorThemes.frame'),
        desc: t('colorThemes.frameHint'),
        role: '--background-secondary',
      },
      {
        key: 'border',
        name: t('colorThemes.border'),
        desc: t('colorThemes.borderHint'),
        role: '--background-modifier-border',
      },
    ],
  },
  {
    title: t('colorThemes.navigation'),
    desc: t('colorThemes.navigationHint'),
    fields: [
      {
        key: 'navBackground',
        name: t('colorThemes.navBackground'),
        desc: t('colorThemes.navBackgroundHint'),
        role: '--mycel-nav-background',
      },
      {
        key: 'navRaised',
        name: t('colorThemes.navRaised'),
        desc: t('colorThemes.navRaisedHint'),
        role: '--mycel-nav-raised',
      },
      {
        key: 'navText',
        name: t('colorThemes.navText'),
        desc: t('colorThemes.navTextHint'),
        role: '--mycel-nav-text',
        on: 'navBackground',
      },
      {
        key: 'navMuted',
        name: t('colorThemes.navMuted'),
        desc: t('colorThemes.navMutedHint'),
        role: '--mycel-nav-text-muted',
        on: 'navBackground',
      },
    ],
  },
  {
    title: t('colorThemes.text'),
    fields: [
      {
        key: 'text',
        name: t('colorThemes.text'),
        desc: t('colorThemes.textHint'),
        role: '--text-normal',
        on: 'background',
      },
      {
        key: 'muted',
        name: t('colorThemes.muted'),
        desc: t('colorThemes.mutedHint'),
        role: '--text-muted',
        on: 'background',
      },
      {
        key: 'faint',
        name: t('colorThemes.faint'),
        desc: t('colorThemes.faintHint'),
        role: '--text-faint',
        on: 'background',
      },
      {
        key: 'heading',
        name: t('colorThemes.heading'),
        desc: t('colorThemes.headingHint'),
        role: '--text-normal',
        on: 'background',
      },
      {
        key: 'link',
        name: t('colorThemes.link'),
        desc: t('colorThemes.linkHint'),
        role: '--text-accent',
        on: 'background',
      },
      {
        key: 'highlight',
        name: t('colorThemes.highlight'),
        desc: t('colorThemes.highlightHint'),
        role: '--text-highlight-bg',
      },
      {
        key: 'codeBackground',
        name: t('colorThemes.codeBackground'),
        desc: t('colorThemes.codeBackgroundHint'),
        role: '--code-background',
      },
    ],
  },
  {
    title: t('colorThemes.accent'),
    fields: [
      {
        key: 'accent',
        name: t('colorThemes.accent'),
        desc: t('colorThemes.accentHint'),
        role: '--interactive-accent',
      },
      {
        key: 'onAccent',
        name: t('colorThemes.onAccent'),
        desc: t('colorThemes.onAccentHint'),
        role: '--text-on-accent',
        on: 'accent',
      },
    ],
  },
  {
    title: t('colorThemes.palette'),
    desc: t('colorThemes.paletteHint'),
    fields: [
      { key: 'red', name: t('colors.red'), desc: t('colorThemes.redHint'), role: '--color-red' },
      {
        key: 'orange',
        name: t('colors.orange'),
        desc: t('colorThemes.orangeHint'),
        role: '--color-orange',
      },
      { key: 'yellow', name: t('colors.yellow'), desc: '', role: '--color-yellow' },
      {
        key: 'green',
        name: t('colors.green'),
        desc: t('colorThemes.greenHint'),
        role: '--color-green',
      },
      { key: 'cyan', name: t('colors.cyan'), desc: '', role: '--color-cyan' },
      { key: 'blue', name: t('colors.blue'), desc: '', role: '--color-blue' },
      { key: 'purple', name: t('colors.purple'), desc: '', role: '--color-purple' },
      { key: 'pink', name: t('colors.pink'), desc: '', role: '--color-pink' },
    ],
  },
];
