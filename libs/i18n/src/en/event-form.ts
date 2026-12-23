import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const eventForm: TranslationOf<typeof de>['eventForm'] = {
  title: 'Title',
  allDay: 'All day',
  start: 'Start',
  startDay: 'Start date',
  startTime: 'Start time',
  end: 'End',
  endDay: 'End date',
  endTime: 'End time',
  repeat: 'Repeat',
  never: 'Never',
  daily: 'Daily',
  weekly: 'Weekly',
  biweekly: 'Every two weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
  keepRule: 'As before (custom rule)',
  lastDay: 'Last day (empty: no end)',
  place: 'Location',
  description: 'Description',
  needsTitle: 'What is the event called?',
  needsDays: 'Start and end need a date.',
  needsTimes: 'Start and end need a time.',
  endsTooEarly: 'The end is before the start.',
  seriesTooShort: 'The series ends before the first event.',
};
