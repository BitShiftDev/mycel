import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const outline: TranslationOf<typeof de>['outline'] = {
  filterPlaceholder: 'Filter headings …',
  filter: 'Filter headings',
  inThisNote: 'In this note',
  noneMatching: 'No heading contains “{{filter}}”.',
  empty: '“{{name}}” has no headings yet. Lines that start with # appear here.',
  goToHeading: 'Go to heading',
  copyLink: 'Copy link',
};
