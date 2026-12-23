import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const print: TranslationOf<typeof de>['print'] = {
  defaultName: 'Note',
  pageMissing: 'The page is missing.',
  printerError: 'The printer reports: {{reason}}',
  pdfFailed: 'Could not save the note as PDF',
  saved: 'Saved as “{{name}}”.',
  showInFolder: 'Show in folder',
  showFailed: 'Could not show it',
  printFailed: 'Could not print',
};
