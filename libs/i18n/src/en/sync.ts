import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const sync: TranslationOf<typeof de>['sync'] = {
  action: 'Sync',
  hint: 'Sync with your other devices.',
};
