import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const openTasks: TranslationOf<typeof de>['openTasks'] = {
  heading: 'Open tasks',
  overdue: 'Overdue',
  today: 'Today',
  upcoming: 'Upcoming',
  undated: 'No date',
  showMore: 'Show {{count, number}} more',
  hideFromNote: 'Hide tasks from “{{name}}”',
  hideInFolder: 'Hide tasks in the folder “{{name}}”',
  manageHidden: 'Manage hidden tasks',
  hidden: 'Tasks from “{{name}}” are hidden.',
  saveFailed: 'Could not save the setting',
};
