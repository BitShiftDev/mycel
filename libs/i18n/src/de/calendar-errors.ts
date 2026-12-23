/** Fehler beim Lesen, Ändern und Abrufen von Kalendern. */
export const calendarErrors = {
  incompleteLink: 'Das ist kein vollständiger Link. Er beginnt mit webcal:// oder https://.',
  wrongLink: 'Ein Kalender-Link beginnt mit webcal:// oder https://.',
  linkWithPassword: 'Links mit Benutzername und Passwort kann Mycel nicht abrufen.',
  noCalendar: 'Das ist keine Kalenderdatei.',
  damaged: 'Die Kalenderdatei ist beschädigt ({{reason}}).',
  eventGone: 'Den Termin gibt es in der Datei nicht mehr.',
  noEvents: 'Darin stehen keine Termine.',
  isSubscribed: '„{{name}}“ ist abonniert und bleibt von selbst aktuell.',
  badCertificate: 'Die Verbindung zu {{host}} ist nicht sicher, das Zertifikat ist ungültig.',
  noConnection: 'Keine Verbindung zu {{host}}.',
  noAnswer: '{{host}} antwortet nicht.',
  refused: '{{host}} verweigert den Zugriff. Vielleicht gilt der Link nicht mehr.',
  unknownCalendar: '{{host}} kennt diesen Kalender nicht. Vielleicht gilt der Link nicht mehr.',
  serverError: '{{host}} meldet einen Fehler ({{status}}).',
  appOnly: 'Abos gibt es nur in der installierten App.',
  noCalendarAtLink: '{{host}} liefert unter diesem Link keinen Kalender.',
} as const;
