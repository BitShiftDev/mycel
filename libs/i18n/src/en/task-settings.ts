import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const taskSettings: TranslationOf<typeof de>['taskSettings'] = {
  title: 'Tasks',
  hide: 'Hide tasks',
  hideHint:
    'Open tasks from these folders and notes do not appear in “Today” or on folder pages. A name such as “Mock exam” matches everything that starts with it; with “/” it is a path, such as “1st semester/Math”.',
  placeholder: 'Name or path',
  hideEntry: 'Hide folder or note',
  showAgain: 'Show “{{name}}” again',
};
