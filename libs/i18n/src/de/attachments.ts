/** Anhänge: Einstellungen und Hinweise beim Einfügen. */
export const attachments = {
  addFailed: '„{{name}}“ konnte nicht in den Vault kommen',
  noteClosed:
    '„{{path}}“ liegt im Vault, steht aber nicht in der Notiz, weil sie inzwischen zu ist.',
  preview: '{{folder}} (für „{{path}}“)',
  exampleNote: '1. Semester/Mathe/Notiz.md',
  vaultRoot: 'Stamm des Vaults',
  title: 'Anhänge',
  folder: 'Ordner für Anhänge',
  folderHint:
    'Hierhin kommen Bilder und andere Medien, die du in eine Notiz einfügst oder hineinziehst. „./“ steht für den Ordner der Notiz, „./Bilder“ für einen Ordner darin, „/“ für den Stamm. {1}, {2} … setzen die Ordner ein, in denen die Notiz liegt: images/{1}/{2} trennt nach Semester und Fach.',
} as const;
