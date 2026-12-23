/** Meldungen des Syncs aus dem Main-Prozess: Git, Einrichtung und Anmeldung bei GitHub. */
export const git = {
  missing:
    'Mycel findet Git nicht. Installiere es von https://git-scm.com und starte Mycel danach neu.',
  outdated: 'Für den Sync braucht Mycel Git {{needed}} oder neuer, installiert ist {{installed}}.',
  reported: 'Git meldet: {{reason}}',
  offline:
    'Der Server ist nicht erreichbar. Deine Änderungen sind auf diesem Rechner gesichert; synchronisiere noch einmal, wenn du wieder Netz hast.',
  staleLock:
    'In diesem Vault liegt noch eine Sperre von Git, vermutlich von einem Absturz. Schließe andere Git-Programme und entferne sie dann.',
  otherOwner:
    'Der Vault-Ordner gehört einem anderen Benutzer dieses Rechners. Git arbeitet darin erst, wenn du ihn mit „git config --global --add safe.directory <Ordner>“ freigibst.',
  noRepository:
    'Dieser Vault ist noch mit keinem Git-Repository verbunden. Das geht unter „Einstellungen → Synchronisierung“.',
  unknownHost:
    'Dieser Rechner kennt den Server noch nicht. Verbinde dich einmal im Terminal mit „git fetch“ und bestätige den Schlüssel des Servers.',
  loginRefused:
    'Der Server hat die Anmeldung abgelehnt. Melde dich einmal im Terminal mit „git push“ oder mit einem Git-Programm an, Mycel nutzt dieselben Zugangsdaten; oder melde dich unter „Einstellungen → Synchronisierung“ neu an, falls du dich dort angemeldet hattest.',
  repositoryNotFound:
    'Das Repository auf dem Server wurde nicht gefunden. Prüfe die Adresse und ob dein Konto Zugriff hat.',
  fileTooLarge:
    'Der Server nimmt eine Datei nicht an, weil sie zu groß ist. Sie steckt in einem früheren Commit, den Mycel nicht ändert.',
  branchProtected:
    'Der Server nimmt Änderungen auf diesem Branch nicht an, etwa weil er geschützt ist.',
  unrelated:
    'Dieser Vault und das Repository auf dem Server haben keinen gemeinsamen Ausgangsstand. Mycel führt sie nicht von selbst zusammen.',
  locked:
    'Ein anderes Git-Programm arbeitet gerade in diesem Vault. Versuche es gleich noch einmal.',
  signingFailed:
    'Git konnte den Commit nicht signieren. Prüfe deinen Signaturschlüssel im Terminal mit „git commit“.',
  bareRepository: 'Dieser Ordner gehört zu einem Git-Repository ohne Arbeitsordner.',
  subfolder:
    'Dieser Vault ist nur ein Unterordner eines Git-Repositorys. Mycel synchronisiert nur ganze Repositorys; öffne den obersten Ordner als Vault.',
  insideRepository:
    'Dieser Vault liegt in einem Ordner, der selbst ein Git-Repository ist. Mycel synchronisiert nur ganze Repositorys; öffne den obersten Ordner als Vault oder verschiebe diesen.',
  noBranch:
    'Im Repository ist gerade kein Branch aktiv, sondern ein einzelner Commit. Wechsle zuerst mit „git switch“ auf deinen Branch.',
  noServer:
    'Dieses Git-Repository kennt noch keinen Server. Verbinde es unter „Einstellungen → Synchronisierung“.',
  manyServers:
    'Dieses Git-Repository kennt mehrere Server. Lege im Terminal mit „git branch --set-upstream-to“ fest, welcher gilt.',
  addressUnchecked: 'Diese Adresse ist noch nicht geprüft.',
  alreadyConnected: 'Dieser Vault ist schon mit einem Repository verbunden.',
  changedMeanwhile:
    'Während des Abgleichs hat ein anderes Programm im Repository gearbeitet. Es ist nichts verloren, synchronisiere einfach noch einmal.',
  notPrepared: 'Der Abgleich ist nicht vorbereitet.',
  alreadyRunning: 'Dieser Vault wird schon synchronisiert.',
  unfinished:
    'Im Repository läuft noch ein {{operation}}. Schließe ihn im Terminal ab oder brich ihn ab, dann kann Mycel synchronisieren.',
  partlyStaged:
    'Für „{{file}}“ ist in Git ein anderer Stand vorgemerkt als im Ordner. Committe ihn oder nimm die Vormerkung mit „git reset“ zurück, sonst ginge er verloren.',
  commit: 'Sync von {{device}}',
  mergeCommit: 'Sync von {{device}}: zusammengeführt',
  onlyThisDevice: 'Mycel: nur für dieses Gerät',
  nestedRepository:
    '„{{file}}“ ist ein eigenes Git-Repository und auf beiden Geräten verschieden. Mycel kann das nicht zusammenführen; löse es im Terminal mit „git merge“.',
  otherDevice: 'anderes Gerät',
  thisDevice: 'dieses Gerät',
  fileNotTaken:
    '„{{file}}“ ließ sich nicht übernehmen ({{reason}}). Vielleicht ist die Datei in einem anderen Programm offen. Der nächste Abgleich macht dort weiter.',
  folderInTheWay: 'An dieser Stelle liegt ein Ordner.',
  folderIsLink: 'Der Ordner „{{folder}}“ ist nur ein Link.',
  othersBusy:
    'Andere Geräte laden gerade ständig Änderungen hoch. Hier ist alles gesichert; synchronisiere in ein paar Minuten noch einmal.',
  signInAgain:
    'Deine Anmeldung bei GitHub fehlt oder ist abgelaufen. Melde dich unter „Einstellungen → Synchronisierung“ neu an.',
  signInCancelled: 'Du hast die Anmeldung auf GitHub abgebrochen.',
  codeExpired: 'Der Code ist abgelaufen. Fordere einen neuen an.',
  signInUnavailable: 'Diese Fassung von Mycel kann sich nicht bei GitHub anmelden.',
  gitHubTrouble: 'GitHub antwortet gerade nicht richtig (Status {{status}}).',
  signInFailed: 'Die Anmeldung bei GitHub ist gescheitert: {{reason}}',
  noVault: 'Kein Vault geöffnet.',
  nameMissing: 'Der Name fehlt.',
  addressMissing: 'Die Adresse fehlt.',
  copyAddress:
    '{{problem}} Kopiere sie auf der Seite des Repositorys, etwa https://github.com/name/notizen.',
  notOnGitHub: 'Das ist keine Adresse eines Repositorys auf GitHub.',
  addressUnknown: 'Mycel versteht diese Adresse nicht.',
  addressHasPassword:
    'In der Adresse steht ein Passwort oder Token. Es läge dann lesbar im Vault-Ordner; nimm die Adresse ohne Zugangsdaten, Mycel meldet sich eigens an.',
  addressInsecure: 'Diese Adresse überträgt Zugangsdaten offen. Nimm die Adresse mit https://.',
} as const;
