import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const panes: TranslationOf<typeof de>['panes'] = {
  noNote: 'No note is open.',
  expand: 'Expand',
  collapse: 'Collapse',
  expandAll: 'Expand all',
  collapseAll: 'Collapse all',
  showMatches: 'Show matches',
  hideMatches: 'Hide matches',
  noTags: 'No tags in the vault.',
  notesWithTag: 'Notes with {{tag}}',
  moveUp: 'Move up',
  moveDown: 'Move down',
};
