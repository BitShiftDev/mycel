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
};
