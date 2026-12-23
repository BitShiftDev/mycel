import type { work as template } from '../de/work';
import type { TranslationOf } from '../translator';

export const work: TranslationOf<typeof template> = {
  attachments: {
    exampleNote: 'Projects/Website/Note.md',
    folderHint:
      'Images and other media that you paste or drag into a note go here. “./” stands for the note’s folder, “./Images” for a folder inside it, “/” for the vault root. {1}, {2} … insert the folders that contain the note: images/{1}/{2} separates by area and project.',
  },
  calendar: {
    assignCourses: 'Assign projects',
    assignCoursesMenu: 'Assign projects …',
    lectures: 'Meetings',
    exams: 'Deadlines',
    openNotes: 'Open minutes',
    openCourse: 'Open project',
    lecture: 'Meeting',
    exam: 'Deadline',
    inCourse: '{{origin}}. {{kind}} in the project “{{name}}”',
    changeCourse: 'Change project',
    assignCourse: 'Assign project',
  },
  folderPage: {
    adoptedExam: 'deadline',
    adoptedBoth: '{{dates}} and the deadline',
    moreLectures: 'More meetings in the calendar',
    exam: 'Deadline',
    examWas: 'The deadline was on {{date}}.',
    examOn: 'Deadline on {{when}}.',
  },
  lessons: {
    script: 'Presentation',
    notes: 'Minutes',
    exercise: 'Task',
  },
  subjects: {
    heading: 'Which project do these events belong to?',
    hint: 'Meetings and deadlines then appear in “Today” and on the page of the project. Mycel does not change your notes.',
    none: 'No project',
    rulesHint:
      'For calendars whose titles differ every week or only give a short code. What you choose for a title above takes precedence; otherwise the rule with the longer text applies.',
    textExample: 'such as PRJ-204',
    assigned_one: 'Assigned {{count, number}} project. The events are now in “Today”.',
    assigned_other: 'Assigned {{count, number}} projects. The events are now in “Today”.',
    lectures_one: '{{count, number}} meeting',
    lectures_other: '{{count, number}} meetings',
    examOn: 'deadline on {{date}}',
  },
  taskSettings: {
    hideHint:
      'Open tasks from these folders and notes do not appear in “Today” or on folder pages. A name such as “Ideas” matches everything that starts with it; with “/” it is a path, such as “Projects/Website”.',
  },
  today: {
    openNotes: 'Open minutes',
    beginNotes: 'Start minutes',
    openScript: 'Open presentation',
    noDates:
      'Mycel does not know of any upcoming session yet. Import or subscribe to your calendar and assign its events to your projects. Or open a project, choose “Edit sessions” and enter meetings and the deadline there.',
    exams: 'Deadlines',
    examsAndSubmissions: 'Deadlines and submissions',
  },
};
