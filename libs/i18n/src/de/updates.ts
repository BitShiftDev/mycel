/** Neue Versionen von Mycel: Suche, Download und Installation. */
export const updates = {
  installPause: 'Das Installieren kann ein paar Minuten dauern, so lange bleibt Mycel geschlossen.',
  verifying: 'Mycel prüft die Signatur der neuen Version …',
  downloading:
    'Mycel lädt Version {{version}}: {{received}} von {{total}}. Du kannst weiterarbeiten.',
  ready: 'Version {{version}} ist geladen und geprüft.',
  installsOnQuit: 'Mycel installiert sie beim Beenden.',
  savesBeforeRestart: 'Vor dem Neustart sichert Mycel deine Notizen.',
  available: 'Version {{version}} ist erschienen; du nutzt {{current}}.',
  availablePrerelease: 'Version {{version}} ist erschienen (Vorabversion); du nutzt {{current}}.',
  signed: 'Ihre Signatur ist gültig.',
  unsigned: 'Sie ist nicht signiert, Mycel kann ihre Echtheit nicht prüfen.',
  upToDate: 'Mycel ist aktuell.',
  neverChecked: 'Bisher nicht gesucht.',
  lastChecked: 'Zuletzt gesucht am {{date}} um {{time}} Uhr.',
  released: 'Mycel {{version}} ist erschienen. Du nutzt {{current}}.',
  downloadStarted:
    'Mycel lädt die neue Version. Den Fortschritt siehst du unter Einstellungen → Über Mycel.',
  downloaded: 'Mycel {{version}} ist geladen und geprüft.',
  updated: 'Mycel ist jetzt auf Version {{version}}.',
  notUpdated: 'Mycel läuft weiter mit der bisherigen Version. {{reason}}',
  notAReleaseList: 'Antwort ist keine Liste von Releases.',
  rateLimited:
    'GitHub nimmt gerade keine Anfragen mehr an. Mycel versucht es beim nächsten Start wieder.',
  rateLimitedUntil:
    'GitHub nimmt ohne Anmeldung 60 Anfragen je Stunde an, die sind aufgebraucht. Versuche es ab {{time}} Uhr noch einmal.',
  offline:
    'GitHub ist nicht erreichbar ({{reason}}). Prüfe die Internetverbindung; Mycel versucht es beim nächsten Start wieder.',
  badStatus: 'GitHub antwortete mit Status {{status}}. Versuche es später noch einmal.',
  checkFailed: 'Die Suche nach neuen Versionen ist fehlgeschlagen: {{reason}}',
  downgrade:
    'GitHub bietet nur Version {{version}} an, obwohl Mycel schon eine neuere kannte. Mycel übergeht sie und wartet auf die nächste.',
  forgedRelease:
    'Version {{version}} auf GitHub ist nicht echt oder beschädigt. Installiere sie nicht.',
  forged: 'Das Update ist nicht echt oder beschädigt und wurde nicht installiert.',
  notVerified: 'Mycel konnte die neue Version vor dem Laden nicht prüfen.',
  gone: 'Die neue Version gibt es auf GitHub nicht mehr. Mycel wartet auf die nächste.',
  downloadBroken:
    'Der Download ist abgebrochen ({{reason}}). Prüfe die Internetverbindung und versuche es noch einmal.',
  diskFull:
    'Für das Update fehlt Speicherplatz, gebraucht werden {{size}}. Schaffe Platz und versuche es noch einmal.',
  notWritable:
    'Mycel darf in den Ordner {{folder}} nicht schreiben. Lade die neue Version von der Seite des Release.',
  blocked:
    'Windows hat den Installer nicht gestartet, etwa wegen Smart App Control oder eines Virenschutzes. Lade die neue Version von der Seite des Release.',
  interrupted:
    'Der Installer ist nicht fertig geworden. Versuche es noch einmal oder lade die neue Version von der Seite des Release.',
  failed: 'Das Update ist gescheitert: {{reason}}',
  wrongHost: 'Antwort von {{host}} statt von GitHub.',
  responseTooLarge: 'Antwort ist zu groß.',
  statusReason: 'GitHub antwortete mit Status {{status}}',
  rateLimitedReason: 'GitHub nimmt gerade keine Anfragen mehr an',
  stalled: 'Es kommen keine Daten mehr an',
  emptyResponse: 'Antwort ohne Inhalt',
  incomplete: 'Die Datei kam nicht vollständig an',
  notAVersion: 'Keine Version: {{value}}',
  enabledMissing: 'Angabe zum Einschalten fehlt.',
  wrongKey: 'Der Update-Schlüssel „{{name}}“ ist kein Ed25519-Schlüssel.',
} as const;
