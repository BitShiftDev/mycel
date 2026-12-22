import { subjectKey } from '@mycel/core/calendar';

/** Unter diesem Namen stehen die Einstellungen des Kalenders in `.mycel/calendar.json`. */
export const CALENDAR_CONFIG_ID = 'calendar';

/** Zu welchem Ordner die Termine eines Fachs gehören, wie es in `.mycel/calendar.json` steht. */
export interface SubjectAssignment {
  /** Das Fach, wie der Kalender es nennt. */
  readonly title: string;
  /** Pfad des Ordners; `null`, wenn die Termine zu keinem Fach gehören. */
  readonly folder: string | null;
}

type Options = Readonly<Record<string, unknown>>;

export function storedAssignments(options: Options): SubjectAssignment[] {
  const value = options['subjects'];
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): SubjectAssignment[] => {
    const { title, folder } = (entry ?? {}) as Partial<Record<keyof SubjectAssignment, unknown>>;
    if (typeof title !== 'string') return [];
    return folder === null || typeof folder === 'string' ? [{ title, folder }] : [];
  });
}

/** Übernimmt neue Zuordnungen; je Fach gilt die letzte. */
export function withAssignments(
  before: readonly SubjectAssignment[],
  added: readonly SubjectAssignment[],
): SubjectAssignment[] {
  const keys = new Set(added.map(({ title }) => subjectKey(title)));
  return [...before.filter(({ title }) => !keys.has(subjectKey(title))), ...added];
}

/** Zieht einen umbenannten Ordner nach; `null`, wenn ihm kein Fach zugeordnet ist. */
export function withRenamedFolder(
  assignments: readonly SubjectAssignment[],
  from: string,
  to: string,
): SubjectAssignment[] | null {
  if (!assignments.some(({ folder }) => folder === from)) return null;
  return assignments.map((each) => (each.folder === from ? { ...each, folder: to } : each));
}
