import { currentProfile, knownProfiles, type Profile } from '@mycel/i18n';
import { fold } from '../lessons/words';
import type { CalendarOccurrence } from './calendar';
import { readSubject, subjectKey, type SubjectEventKind } from './subjects';

/** Was jemand als Art festlegen kann; „other“ gehört zum Fach, zählt aber nicht als Vorlesung. */
export type AssignedKind = SubjectEventKind | 'other';

/** Was für alle Termine eines Titels gilt. Fehlt `folder` oder `kind`, entscheiden die Regeln. */
export interface SubjectAssignment {
  /** Das Fach, wie der Kalender es nennt. */
  readonly title: string;
  /** Pfad des Ordners; `null`, wenn die Termine zu keinem Fach gehören. */
  readonly folder?: string | null;
  readonly kind?: AssignedKind;
}

/** Wo eine Regel ihren Text sucht; bei „every“ gilt sie ohne Text für jeden Termin. */
export type RuleScope = 'title' | 'anywhere' | 'every';

/** Eine eigene Regel, für Kalender, deren Titel das Fach oder die Art nicht so nennen wie erwartet. */
export interface SubjectRule {
  /** Pfad der Kalenderdatei; `null` gilt für alle. */
  readonly calendar: string | null;
  readonly where: RuleScope;
  readonly text: string;
  /** Wie bei {@link SubjectAssignment}; mindestens eins von beiden ist gesetzt. */
  readonly folder?: string | null;
  readonly kind?: AssignedKind;
}

/** Was von einem Termin sagt, um welches Fach es geht. */
export type SubjectText = Pick<
  CalendarOccurrence,
  'title' | 'description' | 'location' | 'categories'
> & {
  /** Pfad der Kalenderdatei. */
  readonly calendar: string;
};

export interface SubjectDecision {
  /** Ordner, `null` für „kein Fach“; `undefined`, wenn niemand etwas festgelegt hat. */
  readonly folder: string | null | undefined;
  readonly kind: AssignedKind;
}

/**
 * Gleich für alle Termine, die zusammen zugeordnet werden. Nennt der Titel kein Fach, etwa nur
 * „Klausur“, zählt er selbst.
 */
export function groupKey(
  event: Pick<SubjectText, 'title' | 'description'>,
  profile: Profile = currentProfile(),
): string {
  return subjectKey(readSubject(event, profile).subject) || subjectKey(event.title);
}

/**
 * Die Zuordnung zu einem Termin. Andere Profile lesen aus „Besprechung Website“ ein anderes Fach;
 * was dort festgelegt wurde, gilt nach dem Wechsel weiter, bis hier etwas anderes gewählt ist.
 */
export function assignmentFor<T>(
  assignments: ReadonlyMap<string, T>,
  event: Pick<SubjectText, 'title' | 'description'>,
): T | undefined {
  const own = assignments.get(groupKey(event));
  if (own !== undefined) return own;
  for (const profile of knownProfiles()) {
    const other = assignments.get(groupKey(event, profile));
    if (other !== undefined) return other;
  }
  return undefined;
}

const normalized = (text: string) => fold(text).replace(/\s+/g, ' ').trim();

/** Ob die Regel überhaupt etwas trifft und etwas festlegt. */
export function isCompleteRule({ where, text, folder, kind }: SubjectRule): boolean {
  const hasCondition = where === 'every' || normalized(text) !== '';
  return hasCondition && (folder !== undefined || kind !== undefined);
}

export function matchesRule(rule: Omit<SubjectRule, 'folder' | 'kind'>, event: SubjectText) {
  if (rule.calendar !== null && rule.calendar !== event.calendar) return false;
  if (rule.where === 'every') return true;
  const text = normalized(rule.text);
  if (text === '') return false;
  const { title, location, description, categories } = event;
  const fields = rule.where === 'title' ? [title] : [title, location, description, ...categories];
  return fields.some((field) => normalized(field).includes(text));
}

/**
 * Die genaueste Regel zuerst: Längerer Text geht vor, danach eine Regel für einen bestimmten
 * Kalender, danach die spätere.
 */
function byPrecision(rules: readonly SubjectRule[]): SubjectRule[] {
  const weight = ({ where, text }: SubjectRule) =>
    where === 'every' ? 0 : normalized(text).length;
  return [...rules]
    .reverse()
    .sort(
      (a, b) => weight(b) - weight(a) || Number(b.calendar !== null) - Number(a.calendar !== null),
    );
}

/**
 * Entscheidet je Termin über Ordner und Art, beides unabhängig: Zuerst zählt, was für den Titel
 * festgelegt ist, dann die genaueste passende Regel. Die Art liest Mycel sonst aus dem Titel.
 */
export function subjectDecider(
  assignments: readonly SubjectAssignment[],
  rules: readonly SubjectRule[],
): (event: SubjectText) => SubjectDecision {
  const byTitle = new Map(assignments.map((each) => [subjectKey(each.title), each]));
  const sorted = byPrecision(rules);
  return (event) => {
    const assignment = assignmentFor(byTitle, event);
    let { folder, kind } = assignment ?? {};
    if (folder === undefined || kind === undefined) {
      const matching = sorted.filter((rule) => matchesRule(rule, event));
      if (folder === undefined) folder = matching.find((rule) => rule.folder !== undefined)?.folder;
      kind ??= matching.find((rule) => rule.kind !== undefined)?.kind;
    }
    return { folder, kind: kind ?? readSubject(event).kind };
  };
}
