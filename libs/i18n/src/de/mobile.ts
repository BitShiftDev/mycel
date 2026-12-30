/** Nur auf Handy und Tablet zu sehen. */
export const mobile = {
  bar: 'Navigation',
  menu: 'Menü',
  context: 'Umfeld',
  commands: 'Befehle',
  done: 'Fertig',
  undo: 'Rückgängig',
  redo: 'Wiederholen',
  indent: 'Einrücken',
  outdent: 'Ausrücken',
  addFiles: 'Dateien hinzufügen',
  share: 'Teilen …',
  shareFailed: 'Teilen ist gescheitert',
  openInOtherApp: 'Mit anderer App öffnen',
  shareFile: 'Datei teilen',
  onLeave: 'Beim Verlassen hochladen',
  onLeaveHint:
    'Wechselst du zu einer anderen App, lädt Mycel deine letzten Änderungen gleich hoch. Ausgeschaltet gehen sie beim nächsten Abgleich mit.',
  getVault:
    'Dieser Vault ist leer. Liegen deine Notizen schon in einem Git-Repository, etwa auf GitHub, holt Mycel sie hierher.',
  connect: 'Verbinden …',
  noSsh:
    'Auf dem Handy erreicht Mycel ein Repository nur über https://. Trage unter „Einstellungen → Synchronisierung“ diese Adresse ein; bei GitHub meldet sich Mycel dafür selbst an.',
  loginRefused:
    'Der Server hat die Anmeldung abgelehnt. Melde dich unter „Einstellungen → Synchronisierung“ bei GitHub an. Bei anderen Servern kann sich Mycel auf dem Handy noch nicht anmelden.',
  closeDrawer: 'Seitenleiste schließen',
} as const;
