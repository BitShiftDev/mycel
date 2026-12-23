import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const common: TranslationOf<typeof de>['common'] = {
  close: 'Close',
  select: 'Select',
  cancel: 'Cancel',
  delete: 'Delete',
  remove: 'Remove',
  rename: 'Rename',
  save: 'Save',
  settings: 'Settings',
  open: 'Open',
  run: 'Run',
  back: 'Back',
  apply: 'Apply',
  reading: 'Reading …',
  retry: 'Try again',
  unknownError: 'unknown error',
  noMatches: 'No matches.',
  undo: 'Undo',
  quoted: '“{{name}}”',
  percent: '{{value}}%',
  missing: '“{{name}}” does not exist (anymore).',
  showFailed: '“{{name}}” could not be displayed. {{reason}}',
};
