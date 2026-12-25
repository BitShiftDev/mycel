import type { WorkTemplateSources } from '../work-templates';

/** Vorlagen für das Profil „Arbeit“. */
export const workTemplates: WorkTemplateSources = {
  folder: 'Vorlagen',
  templates: {
    minutes: {
      name: 'Protokoll',
      description: 'Themen, Entscheidungen und Aufgaben einer Besprechung',
      neutral: { description: 'Themen, Entscheidungen und Aufgaben' },
      example: 'Protokoll Teamrunde',
      text: `---
datum: {{date:YYYY-MM-DD}}
teilnehmende: []
---
# {{title}}

## Themen

- 

## Entscheidungen

- 

## Aufgaben

%% So steht dabei, wer etwas bis wann macht: Angebot senden @Anna bis {{date+7d:DD.MM.YYYY}} %%

- [ ] 
`,
    },
    project: {
      name: 'Projekt',
      description: 'Eigener Ordner mit Ziel, Beteiligten, Besprechungen und Frist',
      neutral: {
        description: 'Eigener Ordner mit Ziel, Beteiligten und Terminen',
        wording: [
          'Woran merkt ihr, dass das Projekt fertig ist?',
          'Woran merkt ihr, dass das Ziel erreicht ist?',
        ],
      },
      example: 'Website Bäckerei Lindner',
      text: `---
status: aktiv
kunde:
verantwortlich:
---
# {{title}}

## Ziel

%% Woran merkt ihr, dass das Projekt fertig ist? %%

## Umfang

- Gehört dazu:
- Gehört nicht dazu:

## Beteiligte

| Person | Aufgabe |
| --- | --- |
|  |  |

## Nächste Schritte

- [ ] 

## Risiken und offene Fragen

- 
`,
    },
    decision: {
      name: 'Entscheidung',
      description: 'Was entschieden wurde, warum und mit welchen Folgen',
      example: 'Neues Kassensystem',
      text: `---
datum: {{date:YYYY-MM-DD}}
status: offen
beteiligte: []
---
# {{title}}

## Ausgangslage

%% Welche Frage steht an, und warum gerade jetzt? %%

## Möglichkeiten

| Möglichkeit | Dafür | Dagegen |
| --- | --- | --- |
|  |  |  |

## Entscheidung

%% Was gilt ab wann, und was gab den Ausschlag? %%

## Folgen

- 
`,
    },
    guide: {
      name: 'Anleitung',
      description: 'Ein Ablauf Schritt für Schritt, damit alle ihn ausführen können',
      example: 'Datensicherung prüfen',
      text: `---
verantwortlich:
geprüft: {{date:YYYY-MM-DD}}
---
# {{title}}

## Wann du das brauchst



## Voraussetzungen

- 

## Schritte

1. 

## Wenn etwas nicht klappt

- 
`,
    },
    onboarding: {
      name: 'Einarbeitung',
      description: 'Aufgaben vom Vorbereiten bis zum ersten Monat',
      neutral: { wording: ['Laufende Projekte und Kunden', 'Laufende Arbeiten und Kunden'] },
      example: 'Einarbeitung Anna Berger',
      text: `---
beginn:
begleitung:
---
# {{title}}

## Vor dem ersten Tag

- [ ] Arbeitsplatz und Geräte vorbereiten
- [ ] Konten und Zugänge anlegen
- [ ] Team informieren und Begleitung festlegen

## Erster Tag

- [ ] Begrüßung und Rundgang
- [ ] Geräte und Zugänge gemeinsam testen
- [ ] Die erste Woche besprechen

## Erste Woche

- [ ] Laufende Projekte und Kunden vorstellen
- [ ] Wichtige Anleitungen lesen
- [ ] Eine erste eigene Aufgabe übernehmen

## Erster Monat

- [ ] Gespräch: Was läuft gut, was fehlt?
- [ ] Ziele für die nächsten Monate festhalten

## Wen man was fragt

| Thema | Person |
| --- | --- |
|  |  |
`,
    },
  },
};
