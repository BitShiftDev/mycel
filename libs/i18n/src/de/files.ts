/** Fehler beim Zugriff auf Vault und Dateien aus dem Main-Prozess. */
export const files = {
  fileMissing: 'Datei "{{path}}" fehlt.',
  folderMissing: 'Ordner "{{path}}" fehlt.',
  shrankWhileReading: '"{{path}}" wurde beim Lesen kürzer.',
  readOnly: 'Nur Lesen ist erlaubt.',
  invalidAddress: 'Ungültige Adresse.',
  vaultNotOpen: 'Dieser Vault ist nicht geöffnet.',
  outsideVault: '"{{path}}" führt aus dem Vault heraus.',
  notAFile: '"{{path}}" ist keine Datei.',
  missing: '"{{path}}" fehlt.',
  unreadable: '"{{path}}" lässt sich nicht lesen.',
  rangeBehindEnd: 'Bereich liegt hinter dem Dateiende.',
  unknownFormat: '{{path}} hat ein unbekanntes Format.',
  pathNotText: 'Der Pfad muss ein Text sein.',
  folderNotFound: 'Ordner "{{path}}" existiert nicht.',
  noVault: 'Kein Vault geöffnet.',
  unknownMethod: 'Unbekannte Vault-Methode "{{method}}".',
  argumentsNotList: 'Argumente müssen eine Liste sein.',
  isFolder: '"{{path}}" ist ein Ordner; „Im Dateimanager zeigen“ öffnet ihn.',
  isProgram:
    '"{{path}}" ist ein Programm oder Skript. Mycel startet so etwas nicht per Klick; über „Im Dateimanager zeigen“ lässt es sich bewusst starten.',
  isExecutable:
    '"{{path}}" ist ausführbar und hat keine Endung. Mycel startet so etwas nicht per Klick; über „Im Dateimanager zeigen“ lässt es sich bewusst öffnen.',
  openFailed:
    '"{{path}}" ließ sich nicht mit dem Standardprogramm öffnen ({{reason}}). Ist für dieses Format ein Programm im System eingerichtet?',
  pathOutsideVault: 'Pfad "{{path}}" liegt außerhalb des Vaults.',
  rootNotRenamable: 'Der Vault-Stamm lässt sich nicht umbenennen.',
  targetExists: 'Ziel "{{path}}" existiert bereits.',
} as const;
