import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const pluginUi: TranslationOf<typeof de>['pluginUi'] = {
  files_one: '{{count, number}} file',
  files_other: '{{count, number}} files',
  clearSearch: 'Clear search',
  needsAttention: 'Needs attention',
  pageFailed: 'This page could not be shown: {{reason}}',
  settingFailed: 'This setting could not be shown: {{reason}}',
  vaultRoot: '/ (vault root)',
  move: 'Move: drag or use the arrow keys',
  chooseSecret: 'Choose a secret',
  newSecret: 'New …',
  secretNameExample: 'Name, such as openai-api-key',
  secretName: 'Name of the secret',
  value: 'Value',
  secretValue: 'Value of the secret',
  noSecret: 'None',
  secretMissing: '{{name}} (missing on this device)',
  secretNameInvalid: 'The name may only contain a–z, 0–9 and single hyphens.',
  secretValueMissing: 'Please enter a value.',
  notSaved: 'Not saved: {{reason}}',
  suggestModalNotReady: 'SuggestModal has no list of suggestions: its constructor did not run.',
};
