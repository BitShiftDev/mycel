import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const bases: TranslationOf<typeof de>['bases'] = {
  needsRenderer: 'Bases need the Markdown renderer.',
  createFailed: 'Could not create the base: {{reason}}',
};
