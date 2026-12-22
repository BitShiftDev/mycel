import type { ColorThemeKey } from '@mycel/core';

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
    title: 'Flächen',
    fields: [
      {
        key: 'background',
        name: 'Hintergrund',
        desc: 'Notizen, Dialoge und Eingabefelder',
        role: '--background-primary',
      },
      {
        key: 'frame',
        name: 'Rahmen',
        desc: 'Tab-Leiste, Fensterrand und Tabellenköpfe',
        role: '--background-secondary',
      },
      {
        key: 'border',
        name: 'Linien',
        desc: 'Ränder und Trennlinien',
        role: '--background-modifier-border',
      },
    ],
  },
  {
    title: 'Navigation',
    desc: 'Die linke Seitenleiste der neuen Oberfläche. Klassisch hat sie die Farben der Flächen.',
    fields: [
      {
        key: 'navBackground',
        name: 'Hintergrund der Navigation',
        desc: 'Fläche hinter Dateibaum und Knöpfen',
        role: '--mycel-nav-background',
      },
      {
        key: 'navRaised',
        name: 'Knöpfe der Navigation',
        desc: 'Suche, „Neu“ und die Zeile unter dem Mauszeiger',
        role: '--mycel-nav-raised',
      },
      {
        key: 'navText',
        name: 'Text der Navigation',
        desc: 'Dateien, Ordner und Knöpfe',
        role: '--mycel-nav-text',
        on: 'navBackground',
      },
      {
        key: 'navMuted',
        name: 'Nebentext der Navigation',
        desc: 'Überschriften und „Mehr“',
        role: '--mycel-nav-text-muted',
        on: 'navBackground',
      },
    ],
  },
  {
    title: 'Text',
    fields: [
      {
        key: 'text',
        name: 'Text',
        desc: 'Notizen und Oberfläche',
        role: '--text-normal',
        on: 'background',
      },
      {
        key: 'muted',
        name: 'Nebentext',
        desc: 'Beschreibungen und Symbole',
        role: '--text-muted',
        on: 'background',
      },
      {
        key: 'faint',
        name: 'Blasser Text',
        desc: 'Platzhalter und Hinweise',
        role: '--text-faint',
        on: 'background',
      },
      {
        key: 'heading',
        name: 'Überschriften',
        desc: 'In Notizen',
        role: '--text-normal',
        on: 'background',
      },
      {
        key: 'link',
        name: 'Links',
        desc: 'Links, Tags und hervorgehobene Schrift',
        role: '--text-accent',
        on: 'background',
      },
      {
        key: 'highlight',
        name: 'Textmarker',
        desc: 'Markierter Text und Suchtreffer',
        role: '--text-highlight-bg',
      },
      {
        key: 'codeBackground',
        name: 'Hintergrund von Code',
        desc: 'Codeblöcke und Code im Text',
        role: '--code-background',
      },
    ],
  },
  {
    title: 'Akzent',
    fields: [
      {
        key: 'accent',
        name: 'Akzent',
        desc: 'Wichtige Knöpfe, Schalter und die offene Datei',
        role: '--interactive-accent',
      },
      {
        key: 'onAccent',
        name: 'Schrift auf dem Akzent',
        desc: 'Ohne eigene Wahl passt sie sich dem Akzent an',
        role: '--text-on-accent',
        on: 'accent',
      },
    ],
  },
  {
    title: 'Bunte Farben',
    desc: 'Für Callouts, Kalender, Canvas-Karten, Code und Meldungen.',
    fields: [
      { key: 'red', name: 'Rot', desc: 'Auch Fehler und Löschen', role: '--color-red' },
      { key: 'orange', name: 'Orange', desc: 'Auch Warnungen', role: '--color-orange' },
      { key: 'yellow', name: 'Gelb', desc: '', role: '--color-yellow' },
      { key: 'green', name: 'Grün', desc: 'Auch Erfolg', role: '--color-green' },
      { key: 'cyan', name: 'Türkis', desc: '', role: '--color-cyan' },
      { key: 'blue', name: 'Blau', desc: '', role: '--color-blue' },
      { key: 'purple', name: 'Violett', desc: '', role: '--color-purple' },
      { key: 'pink', name: 'Rosa', desc: '', role: '--color-pink' },
    ],
  },
];
