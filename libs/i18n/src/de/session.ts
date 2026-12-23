/** Hinweise zum Speichern und zu Änderungen von außen. */
export const session = {
  notSaved: '„{{name}}“ wurde nicht gespeichert. {{reason}}',
  restored:
    '„{{name}}“ wurde außerhalb von Mycel gelöscht, während du darin geschrieben hast. Mycel hat die Notiz mit deinem Text wieder angelegt.',
  conflict:
    '„{{name}}“ wurde auch außerhalb von Mycel geändert, an derselben Stelle wie hier. Deine Fassung bleibt, die andere liegt daneben als „{{copy}}“.',
  compare: 'Vergleichen',
  unsavedNote: 'Nicht gespeichert: {{note}}.',
  unsavedNotes: '{{count, number}} Notizen nicht gespeichert: {{notes}}.',
  vaultStaysOpen: '{{problem}} Der Vault bleibt geöffnet.',
  layoutNotSaved: 'Layout konnte nicht gespeichert werden: {{reason}}',
} as const;
