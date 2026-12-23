import type { TextChanges } from '../translator';
import type { de } from './index';

/**
 * Texte, die im Profil „Arbeit“ anders lauten; alle übrigen kommen aus {@link de}. Bei Mehrzahl
 * stehen immer alle Formen hier.
 */
export const work = {
  attachments: {
    exampleNote: 'Projekte/Website/Notiz.md',
    folderHint:
      'Hierhin kommen Bilder und andere Medien, die du in eine Notiz einfügst oder hineinziehst. „./“ steht für den Ordner der Notiz, „./Bilder“ für einen Ordner darin, „/“ für den Stamm. {1}, {2} … setzen die Ordner ein, in denen die Notiz liegt: images/{1}/{2} trennt nach Bereich und Projekt.',
  },
  calendar: {
    assignCourses: 'Projekte zuordnen',
    assignCoursesMenu: 'Projekte zuordnen …',
    lectures: 'Besprechungen',
    exams: 'Fristen',
    openNotes: 'Protokoll öffnen',
    openCourse: 'Projekt öffnen',
    lecture: 'Besprechung',
    exam: 'Frist',
    inCourse: '{{origin}}. {{kind}} im Projekt „{{name}}“',
    changeCourse: 'Projekt ändern',
    assignCourse: 'Projekt zuordnen',
  },
  folderPage: {
    adoptedExam: 'Frist',
    adoptedBoth: '{{dates}} und Frist',
    moreLectures: 'Weitere Besprechungen im Kalender',
    exam: 'Frist',
    examWas: 'Die Frist war am {{date}}.',
    examOn: 'Frist am {{when}}.',
  },
  lessons: {
    script: 'Präsentation',
    notes: 'Protokoll',
    exercise: 'Aufgabe',
  },
  subjects: {
    heading: 'Zu welchem Projekt gehören diese Termine?',
    hint: 'Besprechungen und Fristen stehen dann auf „Heute“ und auf der Seite des Projekts. Deine Notizen ändert Mycel dabei nicht.',
    none: 'Kein Projekt',
    rulesHint:
      'Für Kalender, deren Titel jede Woche anders lauten oder nur ein Kürzel nennen. Was oben für einen Titel gewählt ist, geht vor; sonst gilt die Regel mit dem längeren Text.',
    textExample: 'etwa PRJ-204',
    assigned_one: '{{count, number}} Projekt zugeordnet. Die Termine stehen jetzt auf „Heute“.',
    assigned_other: '{{count, number}} Projekte zugeordnet. Die Termine stehen jetzt auf „Heute“.',
    lectures_one: '{{count, number}} Besprechung',
    lectures_other: '{{count, number}} Besprechungen',
    examOn: 'Frist am {{date}}',
  },
  taskSettings: {
    hideHint:
      'Offene Aufgaben aus diesen Ordnern und Notizen fehlen in „Heute“ und auf den Ordnerseiten. Ein Name wie „Ideen“ trifft alles, was so beginnt; mit „/“ ist es ein Pfad, etwa „Projekte/Website“.',
  },
  today: {
    openNotes: 'Protokoll öffnen',
    beginNotes: 'Protokoll beginnen',
    openScript: 'Präsentation öffnen',
    noDates:
      'Mycel kennt noch keinen kommenden Termin. Importiere oder abonniere deinen Kalender und ordne die Termine deinen Projekten zu. Oder öffne ein Projekt, wähle „Termine bearbeiten“ und trag dort Besprechungen und Frist ein.',
    exams: 'Fristen',
    examsAndSubmissions: 'Fristen und Abgaben',
  },
} as const satisfies TextChanges<typeof de>;
