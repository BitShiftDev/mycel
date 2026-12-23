/** Drucken und Speichern als PDF. */
export const print = {
  defaultName: 'Notiz',
  pageMissing: 'Die Seite fehlt.',
  printerError: 'Der Drucker meldet: {{reason}}',
  pdfFailed: 'Die Notiz ließ sich nicht als PDF speichern',
  saved: 'Als „{{name}}“ gespeichert.',
  showInFolder: 'Im Ordner zeigen',
  showFailed: 'Zeigen ist gescheitert',
  printFailed: 'Drucken ist gescheitert',
} as const;
