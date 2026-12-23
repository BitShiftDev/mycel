import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const properties: TranslationOf<typeof de>['properties'] = {
  title: 'Properties',
  name: 'Name',
  nameLabel: 'Property name',
  wrongType: 'The value does not match the type “{{type}}”.',
  type: 'Property type',
  typeNamed: 'Type: {{type}}',
  empty: 'Empty',
  removeItem: 'Remove “{{item}}”',
  text: 'Text',
  list: 'List',
  number: 'Number',
  checkbox: 'Checkbox',
  date: 'Date',
  dateTime: 'Date and time',
  tags: 'Tags',
  aliases: 'Aliases',
  unknown: 'Unknown',
  notInserted: 'The properties could not be inserted. Please check the front matter of the note.',
  frontmatterInvalid: 'The front matter does not map keys to values.',
  sortByCount: 'Sort by frequency',
  sortByName: 'Sort by name',
  notesWith: 'Notes with “{{name}}”',
  noneInVault: 'No properties in the vault.',
};
