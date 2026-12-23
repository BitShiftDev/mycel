import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const days: TranslationOf<typeof de>['days'] = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  todayInText: 'today',
  tomorrowInText: 'tomorrow',
  inDays_one: 'in {{count, number}} day',
  inDays_other: 'in {{count, number}} days',
  left_one: '{{count, number}} day left',
  left_other: '{{count, number}} days left',
};
