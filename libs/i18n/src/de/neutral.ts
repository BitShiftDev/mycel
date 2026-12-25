import type { TextChanges } from '../translator';
import type { de } from './index';

/**
 * Texte für Profile mit eigenen Begriffen; alle übrigen kommen aus {@link de}. Die Begriffe setzen
 * `{{area}}`, `{{areas}}`, `{{meeting}}` … ein (`termPlaceholders()`). Mycel kennt ihr Geschlecht
 * nicht: Vor einem Begriff steht deshalb kein Artikel und kein „Kein“, und wo ein Satz ihn beugen
 * müsste, kommt er ohne aus. Hier steht alles, was sonst ein Wort aus Studium oder Arbeit nennt.
 */
export const neutral = {
  attachments: {
    exampleNote: 'Ordner/Unterordner/Notiz.md',
    folderHint:
      'Hierhin kommen Bilder und andere Medien, die du in eine Notiz einfügst oder hineinziehst. „./“ steht für den Ordner der Notiz, „./Bilder“ für einen Ordner darin, „/“ für den Stamm. {1}, {2} … setzen die Ordner ein, in denen die Notiz liegt: images/{1}/{2} trennt nach Ordner und Unterordner.',
  },
  calendar: {
    assignCourses: '{{areas}} zuordnen',
    assignCoursesMenu: '{{areas}} zuordnen …',
    lectures: '{{meetings}}',
    exams: '{{deadlines}}',
    openNotes: '{{notes}} öffnen',
    openCourse: '{{area}} öffnen',
    lecture: '{{meeting}}',
    exam: '{{deadline}}',
    inCourse: '{{origin}}. {{kind}} in „{{name}}“',
    changeCourse: '{{area}} ändern',
    assignCourse: '{{area}} zuordnen',
  },
  folderPage: {
    adoptedExam: '{{deadline}}',
    adoptedBoth: '{{dates}} und {{deadline}}',
    moreLectures: 'Weitere {{meetings}} im Kalender',
    exam: '{{deadline}}',
    examWas: '{{deadline}} war am {{date}}.',
    examOn: '{{deadline}} am {{when}}.',
  },
  lessons: {
    script: '{{script}}',
    notes: '{{notes}}',
    summary: '{{summary}}',
    exercise: '{{exercise}}',
  },
  openTasks: {
    withoutProject: 'Andere Aufgaben',
  },
  study: {
    studyAll: 'Alles abfragen',
    noCourse: 'Nicht zugeordnet',
  },
  subjects: {
    heading: 'Wozu gehören diese Termine?',
    hint: '{{meetings}} und {{deadlines}} stehen dann auf „Heute“ und auf der passenden Ordnerseite. Deine Notizen ändert Mycel dabei nicht.',
    // Im selben Feld steht „Nicht zugeordnet“ für Termine, über die noch niemand entschieden hat.
    none: 'Ohne Zuordnung lassen',
    rulesHint:
      'Für Kalender, deren Titel jede Woche anders lauten oder nur ein Kürzel nennen. Was oben für einen Titel gewählt ist, geht vor; sonst gilt die Regel mit dem längeren Text.',
    textExample: 'etwa AB-204',
    assigned_one: '{{count, number}} Zuordnung gespeichert. Die Termine stehen jetzt auf „Heute“.',
    assigned_other:
      '{{count, number}} Zuordnungen gespeichert. Die Termine stehen jetzt auf „Heute“.',
    lectures_one: '{{count, number}} {{meeting}}',
    lectures_other: '{{count, number}} {{meetings}}',
    examOn: '{{deadline}} am {{date}}',
  },
  taskSettings: {
    hideHint:
      'Offene Aufgaben aus diesen Ordnern und Notizen fehlen in „Heute“ und auf den Ordnerseiten. Ein Name wie „Ideen“ trifft alles, was so beginnt; mit „/“ ist es ein Pfad, etwa „Archiv/2025“.',
  },
  templates: {
    projectName: 'Wie soll der Ordner heißen?',
    projectCreated:
      '„{{name}}“ angelegt. {{meetings}} und {{deadline}} trägst du in „{{note}}“ ein.',
    copyHint:
      'Kopiert die mitgelieferten Vorlagen in den Ordner der Vorlagen. Was dort liegt, geht vor, und du kannst es ändern. Vorhandene Notizen bleiben, wie sie sind.',
  },
  today: {
    openNotes: '{{notes}} öffnen',
    beginNotes: '{{notes}} beginnen',
    openScript: '{{script}} öffnen',
    noDates:
      'Mycel kennt noch keinen kommenden Termin. Importiere oder abonniere deinen Kalender und ordne die Termine zu. Oder öffne einen Ordner, wähle „Termine bearbeiten“ und trag dort {{meetings}} und {{deadline}} ein.',
    exams: '{{deadlines}}',
    examsAndSubmissions: '{{deadlines}} und Abgaben',
  },
} as const satisfies TextChanges<typeof de>;
