/** Fehler, die überall vorkommen, und Fehler der eigenen Plugin-API. */
export const errors = {
  wrongChannel: '"{{target}}.{{method}}" läuft auf dem anderen Kanal.',
  cleanupFailed: '{{count, number}} Aufräumschritt(e) fehlgeschlagen.',
  commandExists: 'Befehl "{{id}}" ist bereits registriert.',
  viewTypeExists: 'View-Typ "{{type}}" ist bereits registriert.',
  extensionsTaken: 'Endung(en) {{extensions}} sind bereits vergeben.',
  contributionExists: 'Beitrag "{{id}}" ist bereits registriert.',
  splitMissing: 'Teilung "{{id}}" gibt es nicht.',
  noViewFor: 'Für Dateien mit der Endung „{{extension}}“ gibt es keine Ansicht.',
  tabGroupMissing: 'Tab-Gruppe "{{id}}" gibt es nicht.',
  tabUnknown: 'Tab "{{id}}" ist dem Workspace unbekannt.',
  trashRefused:
    'Der Papierkorb des Systems hat den Eintrag nicht angenommen, er bleibt unverändert. Auf Netzlaufwerken und manchen Systemen gibt es keinen Papierkorb; dann lässt er sich nur im Dateimanager entfernen.',
  notFound:
    'Der Eintrag existiert nicht mehr, vielleicht wurde er außerhalb von Mycel verschoben oder gelöscht.',
  noPermission:
    'Dafür fehlt die Berechtigung. Prüfen Sie die Zugriffsrechte der Datei oder des Ordners.',
  exists: 'Am Ziel gibt es schon einen Eintrag mit diesem Namen.',
  folderNotEmpty: 'Der Ordner ist nicht leer.',
  diskFull: 'Der Datenträger ist voll. Schaffen Sie Platz und versuchen Sie es erneut.',
  diskReadOnly: 'Der Datenträger ist schreibgeschützt.',
  busy: 'Ein anderes Programm verwendet den Eintrag gerade. Schließen Sie es und versuchen Sie es erneut.',
  nameTooLong: 'Der Name oder der Pfad ist zu lang.',
  isFolder: 'Das ist ein Ordner, erwartet war eine Datei.',
  notAFolder: 'Ein Teil des Pfads ist kein Ordner.',
  tooManyFiles:
    'Zu viele Dateien sind gleichzeitig geöffnet. Schließen Sie einige Tabs und versuchen Sie es erneut.',
  otherDisk: 'Das Ziel liegt auf einem anderen Datenträger.',
  unknown: 'Ein unbekannter Fehler ist aufgetreten.',
  codeBlockExists: 'Für Codeblöcke der Sprache „{{language}}“ ist schon ein Renderer registriert.',
} as const;
