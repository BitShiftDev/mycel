import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const editor: TranslationOf<typeof de>['editor'] = {
  switchToEditing: 'Edit (Ctrl+E)',
  switchToReading: 'Reading view (Ctrl+E)',
  foldedLines_one: '… {{count, number}} line',
  foldedLines_other: '… {{count, number}} lines',
  taskDone: 'Task done',
  taskOpen: 'Task open',
  pastedName: 'Pasted {{time}}',
  link: 'Link',
  heading: 'Heading',
  notSaved: '“{{path}}” could not be saved.',
};
