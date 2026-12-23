import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const canvas: TranslationOf<typeof de>['canvas'] = {
  needsRenderer: 'The canvas needs the Markdown renderer.',
  createFailed: 'Could not create the canvas: {{reason}}',
};
