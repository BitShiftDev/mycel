import { testPdf } from '../../desktop-e2e/src/test-pdf';

function stamp(offset = 0, separator = ''): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(separator);
}

export const MODULE = '3. Semester/Projektmanagement und Informationssysteme';

const NOTE = `---
modul: "[[Projektmanagement und Informationssysteme]]"
tags: [uni, eine-ziemlich-lange-bezeichnung]
---
# Vorlesung über Informationssysteme

Hallo vom **Handy**, siehe [[Leseliste.base]] und [Web](https://example.org).

![[Bild.svg]]

- [ ] Übungsblatt abgeben 📅 ${stamp(0, '-')}

| Informationssysteme | Entscheidungsunterstützungssystem | Führungsunterstützungssystem |
| --- | --- | --- |
| Datenbanken und Informationssysteme | 2,0 | Klausur im Februar |

Im Satz: $a = 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13 + 14 + 15 + 16 + 17$

\`\`\`js
const zeile = 'eine ziemlich lange Zeile Code, die auf keinen Bildschirm eines Handys passt';
\`\`\`

$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2} = 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + \\dots + n - 1 + n$$

> [!tip] Hinweis
> https://example.org/eine/sehr/lange/adresse/ohne/einen/einzigen/leerraum/darin.html
`;

const CARD = (id: string, x: number, text: string) =>
  ({ id, type: 'text', x, y: 0, width: 260, height: 120, text }) as const;

/** Ein Vault mit langen Namen und von jeder Art Datei einer, damit jede Ansicht etwas zu zeigen hat. */
export const SAMPLE_VAULT: Readonly<Record<string, string | Uint8Array>> = {
  [`${MODULE}/Vorlesungen/1. Vorlesung [01.10.2026].md`]: NOTE,
  [`${MODULE}/Skripte/Skript_01.pdf`]: testPdf(3),
  [`${MODULE}/Projektmanagement und Informationssysteme.md`]: '# Modul\n\n[[1. Vorlesung]]\n',
  [`${MODULE}/Übungen/Phasenmodell Bachelorarbeit_loesung.md`]: '# Lösung\n',
  '.mycel/calendar.json': JSON.stringify({
    subjects: [{ title: 'Projektmanagement und Informationssysteme (Präsenz)', folder: MODULE }],
  }),
  'Tafel.canvas': JSON.stringify({
    nodes: [CARD('a', 0, 'Links'), CARD('b', 900, 'Rechts')],
    edges: [{ id: 'e', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left' }],
  }),
  'Leseliste.base':
    'views:\n  - type: table\n    name: Alle Notizen\n    order: [file.name, file.folder, file.size, file.tags]\n',
  'Bild.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="teal"/></svg>',
  'Kalender/Studium.ics': [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:a',
    `DTSTART:${stamp()}T180000`,
    `DTEND:${stamp()}T211500`,
    'RRULE:FREQ=DAILY;COUNT=5',
    'SUMMARY:Projektmanagement und Informationssysteme (Präsenz)',
    'LOCATION:Hochschulzentrum, Raum 3.14',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n'),
  [`${MODULE}/Klausur/Karteikarten/Karteikarten Termin 01.md`]: [
    '> [!question] Was unterscheidet ein Entscheidungsunterstützungssystem von einer Datenbank?',
    '> > [!success]- Antwort',
    '> > Es wertet Daten für Entscheidungen aus.',
    '',
  ].join('\n'),
  'Notiz.md': '# Notiz\n\nFassung vom Handy.\n',
  'Notiz (Konflikt, Laptop, 2026-12-22).md': '# Notiz\n\nFassung vom Laptop.\n',
  'Vorlagen/Vorlesung.md': '# {{title}}\n\n{{date}}\n',
  '.mycel/templates.json': '{"folder":"Vorlagen"}',
};
