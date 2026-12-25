/**
 * @mycel/core/lessons: Termine eines Ordners und die Unterlagen dazu, erkannt an Dateinamen und an
 * `Termine.md`.
 *
 * Wie `@mycel/core/bases` ein eigener Einstieg, damit das Startbundle der App nicht wächst:
 * Importiert wird er nur von Modulen, die erst mit der ersten Ordnerseite geladen werden.
 */
export type {
  CalendarDate,
  CalendarDates,
  CalendarPlan,
  LooseDate,
  PendingDates,
} from './calendar-dates';
export {
  prepareFiling,
  type FilingFolder,
  type FilingModule,
  type FilingPlaces,
  type FilingSuggestion,
} from './filing';
export {
  assignInLessonNote,
  createLessonNote,
  formatDay,
  LESSON_NOTE_NAMES,
  newLessonNoteName,
  parseLessonNote,
  setLessonDates,
  type LessonAssignment,
  type LessonNote,
} from './lesson-note';
export { buildLessonPlan, type Lesson, type LessonPlan, type UnplacedFile } from './lesson-plan';
export {
  isHiddenKind,
  isOwnKind,
  ownKind,
  ownKindName,
  visibleKinds,
  type ByKind,
  type MaterialKind,
} from './material-kinds';
export { isMaterialFolder, readMaterialName, type MaterialFile } from './material-name';
export { isFolderFor, newNotePlace, type NoteKind } from './new-note-name';
