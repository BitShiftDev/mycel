import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const map: TranslationOf<typeof de>['map'] = {
  reach: 'How far the map reaches',
  direct: 'Directly connected',
  oneStepFurther: 'One step further',
  empty: 'Open a note and the map shows what it is connected to.',
  connectedFiles: 'Connected files',
  showMore_one: 'Show {{count, number}} more connection of {{name}}',
  showMore_other: 'Show {{count, number}} more connections of {{name}}',
  lonelyBefore: 'Not connected to anything yet. In a note, type',
  lonelyAfter: 'and choose another one, then it appears here.',
  connectedWith_one: 'Connected to {{count, number}} file',
  connectedWith_other: 'Connected to {{count, number}} files',
  openHint: 'open',
  centerHint: 'move to the center',
  lessonHint: 'same session, move to the center',
  connectedTo: 'Connected to',
  moreOnMap: '{{count, number}} more on the map',
};
