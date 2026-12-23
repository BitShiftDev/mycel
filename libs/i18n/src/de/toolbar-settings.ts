/** Einstellungen der Formatierungsleiste. */
export const toolbarSettings = {
  title: 'Formatierungsleiste',
  show: 'Leiste anzeigen',
  showHint:
    'Knöpfe zum Formatieren an jeder Notiz, die du bearbeitest. Alles auf dieser Seite gilt für alle Vaults auf diesem Gerät.',
  position: 'Position',
  positionHint:
    'Schwebend erscheint die Leiste erst, wenn etwas markiert ist, und steht direkt daran. Escape blendet sie dann aus.',
  top: 'Fest über der Notiz',
  bottom: 'Fest unter der Notiz',
  floating: 'Schwebend am markierten Text',
  presets: 'Vorlagen',
  presetsHint:
    '„Schlank“ zeigt nur das Nötigste, „Alles“ jeden Knopf. Beide stellen die ursprüngliche Reihenfolge her.',
  slim: 'Schlank',
  all: 'Alles',
  buttons: 'Knöpfe',
  buttonsHint:
    'Zum Sortieren am Griff ziehen oder ihn auswählen und Pfeil hoch oder runter drücken. Was in schmalen Fenstern nicht passt, steht unter „Mehr“.',
  addSeparator: 'Trenner hinzufügen',
  separator: 'Trenner',
  removeSeparator: 'Trenner an Stelle {{position, number}} entfernen',
  move: '„{{name}}“ verschieben',
  moved: '„{{name}}“ steht jetzt an Stelle {{position, number}} von {{count, number}}.',
  showButton: '„{{name}}“ anzeigen',
  preview: 'Vorschau: {{buttons}}',
  previewEmpty: 'Kein Knopf ist eingeschaltet, deshalb erscheint keine Leiste.',
  reset: 'Zurücksetzen',
  resetHint: 'Leiste an, fest über der Notiz, mit allen Knöpfen in der ursprünglichen Reihenfolge.',
  presetApplied: 'Vorlage „{{name}}“ übernommen.',
  wasReset: 'Formatierungsleiste zurückgesetzt.',
} as const;
