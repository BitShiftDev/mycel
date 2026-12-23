/**
 * @mycel/core/calendar: Kalenderdateien (iCalendar, RFC 5545) lesen und zusammenführen.
 *
 * Wie `@mycel/core/lessons` ein eigener Einstieg, damit `ical.js` nicht im Startbundle der App
 * landet: Importiert wird er nur von Modulen, die erst mit dem Kalender geladen werden.
 */
export { parseCalendar, type Calendar, type CalendarOccurrence } from './calendar';
export { mergeCalendars, sharesEvents, type CalendarMerge } from './merge-calendars';
export { feedText, feedUrl, sameCalendar } from './calendar-feed';
export {
  addEvent,
  changeEvent,
  readEvent,
  removeEvent,
  type EventDraft,
  type EventTarget,
} from './edit-events';
export type { Repeat } from './repeat';
export {
  matchFolder,
  readSubject,
  subjectKey,
  type FolderMatch,
  type SubjectEvent,
  type SubjectEventKind,
} from './subjects';
export {
  assignmentFor,
  groupKey,
  isCompleteRule,
  matchesRule,
  subjectDecider,
  type AssignedKind,
  type RuleScope,
  type SubjectAssignment,
  type SubjectDecision,
  type SubjectRule,
  type SubjectText,
} from './subject-rules';
