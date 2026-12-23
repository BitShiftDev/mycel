/** Einstellungen zum Dateibaum. */
export const fileTree = {
  hidden_one: 'Eine Datei ausgeblendet.',
  hidden_other: '{{count, number}} Dateien ausgeblendet.',
  formatHidden_one: 'Eine Datei, ausgeblendet.',
  formatHidden_other: '{{count, number}} Dateien, ausgeblendet.',
  formatShown_one: 'Eine Datei, sichtbar.',
  formatShown_other: '{{count, number}} Dateien, sichtbar.',
  title: 'Dateibaum',
  renameFromHeading: 'Dateiname folgt der ersten Überschrift',
  renameFromHeadingHint:
    'Ändert man die erste Zeile einer Notiz (`# Titel`), heißt die Datei nach kurzer Ruhe genauso, und Links in anderen Notizen ziehen mit. Umgekehrt ändert das Umbenennen im Dateibaum die erste Überschrift, wenn sie dem alten Namen entsprach. Öffnen und Laden benennen nie um; ist der Name vergeben, bleibt er, und ein Hinweis sagt warum.',
  supported: 'Unterstützte Formate',
  noneSupported: 'Im Vault liegen noch keine Dateien, die Mycel öffnen kann.',
  supportedHint: 'Immer sichtbar, weil Mycel oder ein Plugin sie öffnet: {{formats}}.',
  showAll: 'Alle Dateien anzeigen',
  showAllHint:
    'Zeigt jede Datei im Vault, auch Formate ohne Ansicht in Mycel oder einem geladenen Plugin. Ein Klick öffnet sie mit dem Standardprogramm des Systems; Programme und Skripte startet Mycel nie.',
  otherFormats: 'Weitere Dateiformate',
  showFormat: '{{format}} im Dateibaum anzeigen',
  onlySupported: 'Im Vault liegen nur Dateien, die Mycel öffnen kann.',
  othersAllShown:
    'Formate im Vault ohne Ansicht in Mycel; ein Klick öffnet sie mit dem Standardprogramm. Solange „Alle Dateien anzeigen“ an ist, stehen sie alle im Dateibaum.',
  noneHidden: 'Keine Datei ist ausgeblendet.',
  othersHint:
    'Formate im Vault ohne Ansicht in Mycel; ein Klick öffnet sie mit dem Standardprogramm. Eingeschaltete stehen im Dateibaum. {{hidden}}',
  noFiles: 'Keine Dateien im Vault.',
} as const;
