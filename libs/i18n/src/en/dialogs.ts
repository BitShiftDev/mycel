import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const dialogs: TranslationOf<typeof de>['dialogs'] = {
  saveFailedDetail: '{{error}}\n\nUnsaved changes will be lost if Mycel closes now.',
  saveFailed: 'An error occurred while saving.',
  backToMycel: 'Back to Mycel',
  quitAnyway: 'Quit anyway',
  updating: 'Mycel is being updated.',
  updatingHint: 'Open it again in a few minutes.',
  chooseNewVault: 'Choose or create a folder for the new vault',
  useAsVault: 'Use as vault',
  openVault: 'Open vault',
  saveAsPdf: 'Save as PDF',
};
