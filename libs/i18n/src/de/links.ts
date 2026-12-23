/** Backlinks, ausgehende Links und Fußnoten in der Seitenleiste. */
export const links = {
  mentionedIn: 'Erwähnt in',
  linkedMentions: 'Verknüpfte Erwähnungen',
  property: 'Eigenschaft „{{name}}“',
  noBacklinks: 'Keine Notiz verweist auf „{{name}}“.',
  links: 'Links',
  noLinks: '„{{name}}“ verweist auf keine Datei.',
  notCreated: 'Noch nicht angelegt',
  goToDefinition: 'Zur Definition von [^{{id}}] springen',
  emptyFootnote: '(leer)',
  noReferenceInText: 'Kein Verweis im Text',
  withoutReference: 'ohne Verweis',
  noFootnotes:
    '„{{name}}“ hat keine Fußnoten. Schreibe [^1] in den Text und darunter [^1]: mit der Anmerkung.',
  missingFootnotes: 'Verweise ohne Fußnote',
  goToReference_one: 'Zum Verweis springen',
  goToReference_other: 'Zum nächsten von {{count, number}} Verweisen springen',
} as const;
