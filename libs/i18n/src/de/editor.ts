/** Editor: Umschalten der Ansicht, Falten, Aufgaben und Einfügen. */
export const editor = {
  switchToEditing: 'Bearbeiten (Strg+E)',
  switchToReading: 'Leseansicht (Strg+E)',
  foldedLines_one: '… {{count, number}} Zeile',
  foldedLines_other: '… {{count, number}} Zeilen',
  taskDone: 'Aufgabe erledigt',
  taskOpen: 'Aufgabe offen',
  pastedName: 'Eingefügt {{time}}',
  link: 'Verlinken',
  heading: 'Überschrift',
  toolbar: 'Formatierung',
  toolbarMore: 'Mehr',
  toolbarLink: 'Link',
  toolbarImage: 'Bild',
  toolbarFormula: 'Formel',
  toolbarUnavailable: '„{{name}}“ geht hier gerade nicht.',
  notSaved: '„{{path}}“ ließ sich nicht speichern.',
} as const;
