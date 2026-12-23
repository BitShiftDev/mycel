import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const fileRecovery: TranslationOf<typeof de>['fileRecovery'] = {
  minutes_one: '{{count, number}} minute',
  minutes_other: '{{count, number}} minutes',
  days_one: '{{count, number}} day',
  days_other: '{{count, number}} days',
  versions: 'Earlier versions',
  openFailed: 'Could not show the earlier versions',
  title: 'File recovery',
  interval: 'Time between versions',
  intervalHint: 'The most often Mycel saves a version while a file is changing.',
  keep: 'Keep for',
  keepHint: 'Older versions are removed. They are stored in the app’s profile, not in the vault.',
  year: '1 year',
};
