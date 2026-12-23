import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const wordCount: TranslationOf<typeof de>['wordCount'] = {
  words_one: '{{count, number}} word',
  words_other: '{{count, number}} words',
  characters_one: '{{count, number}} character',
  characters_other: '{{count, number}} characters',
  minutes_one: '{{count, number}} minute',
  minutes_other: '{{count, number}} minutes',
  total:
    '{{words}}, {{characters}} ({{withoutSpaces}} without spaces), reading time about {{minutes}}',
  selection: 'Selection: {{selected}} of {{words}}',
  selectionDetail: 'Selection: {{selected}}. Whole note: {{total}}',
};
