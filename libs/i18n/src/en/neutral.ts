import type { neutral as template } from '../de/neutral';
import type { TranslationOf } from '../translator';

export const neutral: TranslationOf<typeof template> = {
  attachments: {
    exampleNote: 'Folder/Subfolder/Note.md',
    folderHint:
      'Images and other media that you paste or drag into a note go here. “./” stands for the note’s folder, “./Images” for a folder inside it, “/” for the vault root. {1}, {2} … insert the folders that contain the note: images/{1}/{2} separates by folder and subfolder.',
  },
  calendar: {
    assignCourses: 'Assign {{areas}}',
    assignCoursesMenu: 'Assign {{areas}} …',
    lectures: '{{meetings}}',
    exams: '{{deadlines}}',
    openNotes: 'Open {{notes}}',
    openCourse: 'Open {{area}}',
    lecture: '{{meeting}}',
    exam: '{{deadline}}',
    inCourse: '{{origin}}. {{kind}} in “{{name}}”',
    changeCourse: 'Change {{area}}',
    assignCourse: 'Assign {{area}}',
  },
  folderPage: {
    adoptedExam: '{{deadline}}',
    adoptedBoth: '{{dates}} and {{deadline}}',
    moreLectures: 'More {{meetings}} in the calendar',
    exam: '{{deadline}}',
    examWas: '{{deadline}} was on {{date}}.',
    examOn: '{{deadline}} on {{when}}.',
  },
  lessons: {
    script: '{{script}}',
    notes: '{{notes}}',
    summary: '{{summary}}',
    exercise: '{{exercise}}',
  },
  openTasks: {
    withoutProject: 'Other tasks',
  },
  study: {
    studyAll: 'Study everything',
    noCourse: 'Not assigned',
  },
  subjects: {
    heading: 'What do these events belong to?',
    hint: '{{meetings}} and {{deadlines}} then appear in “Today” and on the matching folder page. Mycel does not change your notes.',
    none: 'Leave unassigned',
    rulesHint:
      'For calendars whose titles differ every week or only give a short code. What you choose for a title above takes precedence; otherwise the rule with the longer text applies.',
    textExample: 'such as AB-204',
    assigned_one: 'Saved {{count, number}} assignment. The events are now in “Today”.',
    assigned_other: 'Saved {{count, number}} assignments. The events are now in “Today”.',
    lectures_one: '{{count, number}} {{meeting}}',
    lectures_other: '{{count, number}} {{meetings}}',
    examOn: '{{deadline}} on {{date}}',
  },
  taskSettings: {
    hideHint:
      'Open tasks from these folders and notes do not appear in “Today” or on folder pages. A name such as “Ideas” matches everything that starts with it; with “/” it is a path, such as “Archive/2025”.',
  },
  templates: {
    projectName: 'What should the folder be called?',
    projectCreated: 'Created “{{name}}”. Enter {{meetings}} and {{deadline}} in “{{note}}”.',
    copyHint:
      'Copies the templates that come with Mycel to the template folder. What is there takes precedence, and you can change it. Existing notes stay as they are.',
  },
  today: {
    openNotes: 'Open {{notes}}',
    beginNotes: 'Start {{notes}}',
    openScript: 'Open {{script}}',
    noDates:
      'Mycel does not know of any upcoming session yet. Import or subscribe to your calendar and assign its events. Or open a folder, choose “Edit sessions” and enter {{meetings}} and {{deadline}} there.',
    exams: '{{deadlines}}',
    examsAndSubmissions: '{{deadlines}} and submissions',
  },
};
