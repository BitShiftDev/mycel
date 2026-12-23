/** Synchronisierung: Stand, Ergebnis eines Abgleichs und Rückfragen. */
export const sync = {
  action: 'Synchronisieren',
  hint: 'Mit deinen anderen Geräten abgleichen.',
  nowAutomatic: 'Dieser Vault synchronisiert sich jetzt von selbst.',
  pending: 'Änderungen offen',
  pendingHint: 'Mycel lädt sie nach einer Schreibpause hoch. Klicken gleicht sofort ab.',
  paused: 'Sync angehalten',
  pausedHint:
    'Der Vault geht jetzt nach {{address}} (Branch „{{branch}}“). Klicken, um das zu bestätigen.',
  running: 'Synchronisiert …',
  runningHint: 'Der Abgleich läuft.',
  nothingSynced: '{{reason}} Es wurde nichts synchronisiert.',
  confirmTitle: 'Diesen Vault synchronisieren?',
  confirmText:
    'Mycel lädt alle Dateien dieses Vaults nach {{address}} (Branch „{{branch}}“) hoch und holt von dort die Änderungen deiner anderen Geräte. Was in .gitignore steht, bleibt hier. Dabei laufen auch Programme, die in den Git-Einstellungen dieses Ordners stehen; bestätige das nur für Vaults, denen du vertraust. Mycel fragt für dieses Ziel nur einmal.',
  offerAutomatic:
    'Soll dieser Vault sich künftig von selbst synchronisieren? Mycel gleicht dann beim Öffnen, in Schreibpausen und vor dem Beenden ab.',
  turnOn: 'Einschalten',
  notNow: 'Nicht jetzt',
  offline: 'Offline',
  offlineHint: 'Mycel gleicht ab, sobald der Server erreichbar ist. Klicken versucht es jetzt.',
  notSynced: 'Nicht synchronisiert',
  clickToRetry: '{{reason}} Klicken versucht es erneut.',
  failed: 'Synchronisieren ist gescheitert. {{reason}}',
  removeLock: 'Sperre entfernen',
  syncedAt: 'Synchronisiert um {{time}}',
  clickToRepeat: '{{report}} Klicken gleicht erneut ab.',
  compare: 'Vergleichen',
  upToDate: 'Alles ist auf dem neuesten Stand.',
  result: 'Synchronisiert: {{parts}}.',
  uploaded_one: '{{count, number}} Datei hochgeladen',
  uploaded_other: '{{count, number}} Dateien hochgeladen',
  received_one: '{{count, number}} Datei empfangen',
  received_other: '{{count, number}} Dateien empfangen',
  andMore: '{{names}} und {{count, number}} weitere',
  conflict:
    '„{{name}}“ wurde auch auf einem anderen Gerät geändert, und beides passt nicht zusammen. Deine Fassung bleibt, die andere liegt daneben als „{{copy}}“.',
  conflicts:
    '{{count, number}} Dateien wurden auch auf einem anderen Gerät geändert, und beides passt nicht zusammen: {{names}}. Deine Fassungen bleiben, die anderen liegen mit „(Konflikt, …)“ im Namen daneben.',
  kept: 'Auf einem Gerät gelöscht, auf dem anderen geändert: {{names}}. Damit nichts verloren geht, bleibt die geänderte Fassung.',
  tooLarge: 'Zu groß zum Hochladen (über 100 MB): {{names}}.',
  ownRepositories: 'Eigene Git-Repositorys im Vault überträgt Mycel nicht: {{names}}.',
  closingTitle: 'Wird noch synchronisiert …',
  closingText:
    'Mycel lädt deine letzten Änderungen hoch, damit sie auf deinen anderen Geräten ankommen. Wartest du nicht, bleiben sie auf diesem Rechner und gehen beim nächsten Öffnen mit.',
  doNotWait: 'Nicht warten',
} as const;
