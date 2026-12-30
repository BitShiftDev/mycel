/** Rahmen des Einstellungsfensters und seine Suche. */
export const settings = {
  groupGeneral: 'Allgemein',
  groupEditor: 'Editor',
  groupFiles: 'Dateien',
  groupNotes: 'Notizen und Aufgaben',
  groupSync: 'Sync und Sicherung',
  groupPlugins: 'Plugins',
  search: 'Einstellung suchen …',
  searchLabel: 'Einstellungen durchsuchen',
  empty: 'Keine Einstellungen vorhanden.',
  tabFailed: 'Dieser Tab konnte nicht angezeigt werden: {{reason}}',
  moreHits: 'und {{count, number}} weitere',
  noHits: 'Keine Einstellung passt zu „{{query}}“.',
  unreadTabs:
    'Einstellungen eines Plugins findet die Suche, sobald du seinen Tab einmal geöffnet hast.',
  tabSync: 'Synchronisierung',
  tabCommunityPlugins: 'Community-Plugins',
  result: 'Ergibt: {{value}}',
} as const;
