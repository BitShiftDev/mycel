import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const editorMenu: TranslationOf<typeof de>['editorMenu'] = {
  noSuggestions: 'No suggestions',
  wordNotFound: 'The word could not be found in the text',
  addToDictionary: 'Add to dictionary',
  spellcheckOff: 'Spell check is turned off',
  turnOn: 'Turn on',
  noClipboard: 'The clipboard is not available.',
  cutFailed: 'Could not cut.',
  copyFailed: 'Could not copy.',
  pasteFailed: 'Could not paste.',
  addWordFailed: 'The word could not be added to the dictionary.',
  turnOnFailed: 'Spell check could not be turned on.',
};
