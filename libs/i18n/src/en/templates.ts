import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const templates: TranslationOf<typeof de>['templates'] = {
  formatHint: 'Format of {{placeholder}}, in Moment.js format.',
  search: 'Search templates …',
  none: 'No template found.',
  noneIn: 'No template found in “{{folder}}”.',
  insert: 'Insert',
  title: 'Templates',
  folder: 'Template folder',
  folderHint: 'Notes in this folder are offered when you insert a template.',
  folderExample: 'e.g. Templates',
  timeFormat: 'Time format',
  own: 'Your templates',
  included: 'From Mycel',
  notes: 'All notes',
  noteName: 'What should the note be called?',
  projectName: 'What is the project called?',
  create: 'Create',
  createFailed: 'Could not create the note',
  insertFailed: 'Could not insert the template',
  projectCreated: 'Created “{{name}}”. Enter meetings and the deadline in “{{note}}”.',
  copy: 'Customize the templates from Mycel',
  copyHint:
    'Copies Minutes, Project, Decision, Guide and Onboarding to the template folder. What is there takes precedence, and you can change it. Existing notes stay as they are.',
  copyButton: 'Copy to the vault',
  copied_one: '{{count, number}} template is now in “{{folder}}”.',
  copied_other: '{{count, number}} templates are now in “{{folder}}”.',
  nothingToCopy: 'All templates are already in “{{folder}}”.',
  copyFailed: 'Could not copy the templates',
};
