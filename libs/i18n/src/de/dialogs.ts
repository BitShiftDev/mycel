/** Dialoge des Systems, die der Main-Prozess zeigt. */
export const dialogs = {
  saveFailedDetail:
    '{{error}}\n\nUngesicherte Änderungen gehen verloren, wenn Mycel jetzt schließt.',
  saveFailed: 'Beim Sichern ist ein Fehler aufgetreten.',
  backToMycel: 'Zurück zu Mycel',
  quitAnyway: 'Trotzdem beenden',
  updating: 'Mycel wird gerade aktualisiert.',
  updatingHint: 'Öffne es in ein paar Minuten noch einmal.',
  chooseNewVault: 'Ordner für den neuen Vault wählen oder anlegen',
  useAsVault: 'Als Vault verwenden',
  openVault: 'Vault öffnen',
  saveAsPdf: 'Als PDF speichern',
} as const;
