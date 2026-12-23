import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const pagePreview: TranslationOf<typeof de>['pagePreview'] = {
  sectionMissing: 'There is no “{{section}}” in “{{note}}”.',
  empty: '“{{name}}” is empty.',
  notCreated: '“{{name}}” has not been created yet.',
};
