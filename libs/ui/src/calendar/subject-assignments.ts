import {
  isCompleteRule,
  subjectKey,
  type AssignedKind,
  type RuleScope,
  type SubjectAssignment,
  type SubjectRule,
} from '@mycel/core/calendar';

/** Unter diesem Namen stehen die Einstellungen des Kalenders in `.mycel/calendar.json`. */
export const CALENDAR_CONFIG_ID = 'calendar';

type Options = Readonly<Record<string, unknown>>;

const KINDS: readonly unknown[] = [
  'lesson',
  'exam',
  'submission',
  'other',
] satisfies AssignedKind[];
const SCOPES: readonly unknown[] = ['title', 'anywhere', 'every'] satisfies RuleScope[];

/** Was festgelegt ist; Unlesbares, etwa aus einer neueren Version, gilt als nicht festgelegt. */
function outcomeOf({ folder, kind }: Partial<Record<'folder' | 'kind', unknown>>) {
  return {
    ...(folder === null || typeof folder === 'string' ? { folder } : {}),
    ...(KINDS.includes(kind) ? { kind: kind as AssignedKind } : {}),
  };
}

function entriesOf(value: unknown): Partial<Record<string, unknown>>[] {
  return Array.isArray(value) ? value.map((entry: unknown) => entry ?? {}) : [];
}

export function storedAssignments(options: Options): SubjectAssignment[] {
  return entriesOf(options['subjects']).flatMap((entry): SubjectAssignment[] => {
    const { title } = entry;
    const outcome = outcomeOf(entry);
    if (typeof title !== 'string' || Object.keys(outcome).length === 0) return [];
    return [{ title, ...outcome }];
  });
}

export function storedRules(options: Options): SubjectRule[] {
  return entriesOf(options['rules']).flatMap((entry): SubjectRule[] => {
    const { calendar = null, where, text = '' } = entry;
    if (calendar !== null && typeof calendar !== 'string') return [];
    if (!SCOPES.includes(where) || typeof text !== 'string') return [];
    const rule = { calendar, where: where as RuleScope, text, ...outcomeOf(entry) };
    return isCompleteRule(rule) ? [rule] : [];
  });
}

/** Übernimmt neue Zuordnungen; je Fach gilt die letzte. Eine ohne Ordner und Art hebt sie auf. */
export function withAssignments(
  before: readonly SubjectAssignment[],
  added: readonly SubjectAssignment[],
): SubjectAssignment[] {
  const keys = new Set(added.map(({ title }) => subjectKey(title)));
  return [
    ...before.filter(({ title }) => !keys.has(subjectKey(title))),
    ...added.filter(({ folder, kind }) => folder !== undefined || kind !== undefined),
  ];
}

/**
 * Zieht umbenannte Ordner und Kalender in Zuordnungen und Regeln nach. Liefert nur, was sich
 * geändert hat.
 */
export function withRenamedPath(options: Options, from: string, to: string): Options {
  const subjects = storedAssignments(options);
  const rules = storedRules(options);
  const isFolder = ({ folder }: { readonly folder?: string | null }) => folder === from;
  const isCalendar = ({ calendar }: SubjectRule) => calendar === from;
  return {
    ...(subjects.some(isFolder)
      ? { subjects: subjects.map((each) => (isFolder(each) ? { ...each, folder: to } : each)) }
      : {}),
    ...(rules.some((rule) => isFolder(rule) || isCalendar(rule))
      ? {
          rules: rules.map((rule) => ({
            ...rule,
            ...(isFolder(rule) ? { folder: to } : {}),
            ...(isCalendar(rule) ? { calendar: to } : {}),
          })),
        }
      : {}),
  };
}
