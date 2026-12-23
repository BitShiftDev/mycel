/** Tägliche Notizen. */
export const dailyNotes = {
  title: 'Tägliche Notizen',
  dateFormat: 'Datumsformat',
  dateFormatHint: 'Dateiname der täglichen Notiz im Format von Moment.js; „/“ legt Unterordner an.',
  folder: 'Ordner für neue Notizen',
  folderHint: 'Leer lassen für den obersten Ordner des Vaults.',
  folderExample: 'z. B. Journal',
  template: 'Vorlage',
  templateHint: 'Pfad der Vorlage für neue tägliche Notizen, mit oder ohne „.md“.',
  templateExample: 'z. B. Vorlagen/Tag',
  openOnStart: 'Beim Start öffnen',
  openOnStartHint: 'Öffnet beim Öffnen des Vaults die heutige Notiz.',
} as const;
