/** Einstellungen „Über Mycel“. */
export const about = {
  title: 'Über Mycel',
  compatibility: 'Kompatibilität',
  compatibilityHint: 'Community-Plugins für die Plugin-API {{version}}',
  compatibilityUnknown: 'Die Community-Plugins laden noch oder sind nicht verfügbar.',
  unknown: 'unbekannt',
  report: 'Fehler melden',
  reportHint:
    'Stellt einen Bericht mit Versionen, Plugins und den letzten Fehlern zusammen. Du siehst ihn vor dem Teilen; Mycel sendet nichts selbst.',
  project: 'Projektseite',
  projectHint: 'Quelltext, bekannte Fehler und neue Versionen auf GitHub. Lizenz: MPL-2.0.',
  openGitHub: 'Auf GitHub öffnen',
  checkOnStart: 'Beim Start nach neuen Versionen suchen',
  checkOnStartHint:
    'Fragt höchstens einmal am Tag die öffentliche Liste der Releases auf GitHub ab, ohne Anmeldung. Von einer neuen Version lädt Mycel nur die signierte Update-Datei und prüft sie, dann zeigt es einen Hinweis. Die Version selbst lädt es erst auf deinen Klick. Mycel sendet nichts über dich oder deinen Vault.',
  newVersions: 'Neue Versionen',
  download: 'Download der neuen Version',
  viewRelease: 'Release ansehen',
  updateOnQuit: 'Beim Beenden aktualisieren',
  checkNow: 'Jetzt suchen',
  checking: 'Sucht …',
  startDownload: 'Herunterladen',
  restartAndUpdate: 'Neu starten und aktualisieren',
  desktopOnly: 'Nur in der Desktop-App verfügbar.',
  whatsNew: 'Was ist neu',
  downloadSize: 'Herunterladen ({{size}})',
  tagline: 'Notizen als Markdown-Dateien, kompatibel mit Obsidian-Plugins.',
} as const;
