/** Frühere Versionen von Dateien. */
export const fileRecovery = {
  minutes_one: '{{count, number}} Minute',
  minutes_other: '{{count, number}} Minuten',
  days_one: '{{count, number}} Tag',
  days_other: '{{count, number}} Tage',
  versions: 'Frühere Versionen',
  openFailed: 'Die früheren Versionen ließen sich nicht zeigen',
  title: 'Dateiwiederherstellung',
  interval: 'Abstand zwischen Versionen',
  intervalHint: 'So oft sichert Mycel höchstens, während sich eine Datei ändert.',
  keep: 'Aufbewahren',
  keepHint: 'Ältere Versionen werden entfernt. Sie liegen im Profil der App, nicht im Vault.',
  year: '1 Jahr',
} as const;
