import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const switcher: TranslationOf<typeof de>['switcher'] = {
  noFile: 'No file found.',
  placeholder: 'Find a file or create a new one …',
  inNewTab: 'In new tab',
  create: 'Create new',
  createNamed: 'Create “{{name}}”',
};
