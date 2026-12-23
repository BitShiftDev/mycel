import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const session: TranslationOf<typeof de>['session'] = {
  notSaved: '“{{name}}” was not saved. {{reason}}',
  restored:
    '“{{name}}” was deleted outside Mycel while you were writing in it. Mycel created the note again with your text.',
  conflict:
    '“{{name}}” was also changed outside Mycel, in the same place as here. Your version stays; the other one is next to it as “{{copy}}”.',
  compare: 'Compare',
  unsavedNote: 'Not saved: {{note}}.',
  unsavedNotes: '{{count, number}} notes not saved: {{notes}}.',
  vaultStaysOpen: '{{problem}} The vault stays open.',
  layoutNotSaved: 'The layout could not be saved: {{reason}}',
};
