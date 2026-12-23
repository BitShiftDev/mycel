/** Wortzähler in der Statusleiste. */
export const wordCount = {
  words_one: '{{count, number}} Wort',
  words_other: '{{count, number}} Wörter',
  characters_one: '{{count, number}} Zeichen',
  characters_other: '{{count, number}} Zeichen',
  minutes_one: '{{count, number}} Minute',
  minutes_other: '{{count, number}} Minuten',
  total:
    '{{words}}, {{characters}} ({{withoutSpaces}} ohne Leerzeichen), Lesezeit etwa {{minutes}}',
  selection: 'Auswahl: {{selected}} von {{words}}',
  selectionDetail: 'Auswahl: {{selected}}. Ganze Notiz: {{total}}',
} as const;
