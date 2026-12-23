import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const lessons: TranslationOf<typeof de>['lessons'] = {
  script: 'Slides',
  notes: 'Notes',
  summary: 'Summary',
  exercise: 'Exercise',
  session: 'Session {{number}}',
  sessionNamed: 'Session {{number}}: {{topic}}',
  nameFits: '“{{name}}” matches the file name.',
  namedLike: 'Named like “{{name}}” there.',
  wordInNames: 'Other file names there contain “{{word}}” as well.',
  topicOfSession: '“{{word}}” is the topic of session {{number}}.',
  topicKnown: '“{{word}}” is a topic there.',
  dayOfSession: '{{day}} is the day of session {{number}}.',
};
