/** Assistent „Vault verbinden“ und die Anmeldung bei GitHub. */
export const syncSetup = {
  signIn: 'Bei GitHub anmelden',
  enterCode:
    'Gib diesen Code auf GitHub ein und bestätige dort. Mycel macht danach von selbst weiter.',
  copyCode: 'Code kopieren und GitHub öffnen',
  signInUnfinished: 'Die Anmeldung ist nicht fertig geworden.',
  newCode: 'Neuen Code anfordern',
  requesting: 'Wird angefordert …',
  requestingCode: 'Mycel fragt bei GitHub einen Code an …',
  noCode: 'Mycel hat keinen Code bekommen.',
  addressExample: 'https://github.com/name/notizen',
  address: 'Adresse des Repositorys',
  noneYet: 'Noch keins?',
  createRepository: 'Privates Repository auf GitHub anlegen',
  leaveEmpty: 'Lass es dort leer, also ohne README.',
  connect: 'Vault verbinden',
  whichRepository: 'Mit welchem Git-Repository soll sich dieser Vault abgleichen?',
  next: 'Weiter',
  checking: 'Wird geprüft …',
  checkingRepository: 'Mycel prüft das Repository …',
  grantAccess: 'Zugriff freigeben',
  grantAccessHint:
    'Mycel darf „{{repo}}“ noch nicht öffnen. Wähle auf GitHub „Only select repositories“ und dort dieses Repository. Gibt es das Repository nicht, brich ab und prüfe die Adresse.',
  grantOnGitHub: 'Auf GitHub freigeben',
  checkAgain: 'Erneut prüfen',
  target: '{{address}} (Branch „{{branch}}“)',
  uploadTitle: 'Vault hochladen?',
  uploadText: 'Das Repository ist leer. Mycel lädt alle Dateien dieses Vaults dorthin hoch.',
  mergeTitle: 'Vault zusammenführen?',
  mergeText:
    'Im Repository liegen schon Dateien. Mycel holt sie in diesen Vault und lädt hoch, was nur hier liegt. Gleichnamige Dateien mit anderem Inhalt bleiben beide: deine Fassung an ihrem Platz, die andere als „(Konflikt, …)“ daneben.',
  privacy:
    'Was in .gitignore steht, bleibt hier. Wer das Repository öffnen darf, kann deine Notizen lesen; nimm deshalb ein privates.',
  connectAndSync: 'Verbinden und synchronisieren',
  connecting: 'Wird verbunden …',
} as const;
