/**
 * Profile: Auswahl auf der Startseite, Prüfung und Hinweise. Was nur der Tab „Profil“ zeigt, steht in
 * `profile-editor.ts` und lädt erst mit ihm.
 */
export const profile = {
  title: 'Profil',
  question: 'Wofür nutzt du Mycel?',
  study: 'Studium',
  studyText: 'Fächer, Vorlesungen, Klausuren',
  work: 'Arbeit',
  workText: 'Projekte, Besprechungen, Fristen',
  blank: 'Leer',
  blankText: 'Bereiche, Treffen, Stichtage',
  later: 'Das lässt sich später für jeden Vault in den Einstellungen ändern.',
  saveFailed: 'Das Profil ließ sich nicht speichern',
  gone: '„{{id}}“ steht nicht mehr in profile.json.',
  notObject: 'Hier fehlen Name, Vorlage und Begriffe.',
  idTaken: '„{{id}}“ ist für eine Vorlage vergeben.',
  nameEmpty: 'Der Name fehlt.',
  templateUnknown: 'Diese Vorlage gibt es nicht. Möglich sind {{templates}}.',
  termEmpty: 'Der Begriff fehlt.',
  termPair: 'Der Begriff braucht Einzahl und Mehrzahl.',
  termWithoutLetters: 'Ein Begriff braucht Buchstaben oder Ziffern.',
  termCharacter: '„{{character}}“ ist in Begriffen nicht erlaubt.',
  termHidden: 'Ein Begriff darf nicht mit einem Punkt beginnen.',
  termTaken: '„{{word}}“ passt in „{{note}}“ schon zu einer anderen Spalte.',
  propertyTaken: 'Die Eigenschaft „{{property}}“, die daraus entsteht, ist schon vergeben.',
  notSwitch: 'Erlaubt sind nur true und false.',
  deleted: 'Profil „{{name}}“ gelöscht.',
  discarded: 'Änderungen an „{{name}}“ nicht übernommen.',
  resume: 'Weiter bearbeiten',
} as const;
