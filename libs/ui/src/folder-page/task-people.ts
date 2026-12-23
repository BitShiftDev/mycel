import { textComparer } from '@mycel/i18n';
import type { OpenTask } from './open-tasks';

/** Wer für eine Aufgabe zuständig ist. */
export interface Person {
  /** Zum Vergleichen: Groß- und Kleinschreibung zählt nicht. */
  readonly key: string;
  readonly name: string;
  /** So steht die Person in der Notiz: `@Anna` oder `@[[Personen/Anna Berger|Anna]]`. */
  readonly mention: string;
}

/**
 * `@Anna`, `@anna.berger`, `@[[Anna Berger]]` und `[[@Anna Berger]]`. Kein Treffer sind Adressen
 * (`info@…`), Paketnamen (`@angular/core`) und Angaben anderer Programme wie `@due(…)`.
 */
const MENTION =
  /(?<![\p{L}\p{N}_.@/[-])(?:@\[\[([^\][|#]+)(?:#[^\][|]*)?(?:\|([^\][]*))?\]\]|\[\[@([^\][|#]+)(?:#[^\][|]*)?(?:\|([^\][]*))?\]\]|@(\p{L}[\p{L}\p{N}_-]*(?:\.[\p{L}\p{N}_-]+)*)(?![\p{L}\p{N}_/@(-]))/gu;

/** Zeichen, vor denen neue Zuständige stehen: Das Plugin „Tasks“ liest seine Angaben am Zeilenende. */
const TRAILING = /\s*(?:[📅⏳🛫✅➕❌🔁⏫🔼🔽🔺⏬🆔⛔🏁]|\^[\w-]+\s*$)/u;

export function personOf(name: string, mention = mentionFor(name)): Person {
  return { key: name.normalize('NFC').toLowerCase(), name, mention };
}

/** Schreibweise für jemanden, der noch nirgends steht; Namen mit Leerzeichen brauchen einen Link. */
function mentionFor(name: string): string {
  const plain = `@${name}`;
  return [...plain.matchAll(MENTION)][0]?.[0] === plain ? plain : `@[[${name}]]`;
}

/** Zuständige in der Zeile einer Aufgabe, jede Person einmal. Code zählt nicht. */
export function peopleIn(line: string): Person[] {
  const people = new Map<string, Person>();
  for (const match of withoutCode(line).matchAll(MENTION)) {
    const [mention] = match;
    const name = nameIn(match);
    if (name === '') continue;
    const person = personOf(name, mention);
    if (!people.has(person.key)) people.set(person.key, person);
  }
  return [...people.values()];
}

/** Der Name ohne den Ordner, in dem die Notiz der Person liegt. */
function nameIn([, link, , linkWithAt, , plain]: RegExpExecArray): string {
  return (link ?? linkWithAt ?? plain ?? '').split('/').at(-1)!.trim();
}

/** So steht eine Person im Text der Aufgabe: mit dem Anzeigetext ihres Links, sonst mit Namen. */
function shownName(match: RegExpExecArray): string {
  const alias = (match[2] ?? match[4] ?? '').trim().replace(/^@/, '');
  return `@${alias || nameIn(match)}`;
}

/** Ersetzt Links auf Personen durch das, was man davon sieht. Code bleibt, wie er ist. */
export function nameMentions(line: string): string {
  let text = '';
  let end = 0;
  for (const match of withoutCode(line).matchAll(MENTION)) {
    text += line.slice(end, match.index) + shownName(match);
    end = match.index + match[0].length;
  }
  return text + line.slice(end);
}

/** Gleich lang wie vorher, damit Stellen darin auch im Original stimmen. */
function withoutCode(line: string): string {
  return line.replace(/`[^`]*`/g, (code) => ' '.repeat(code.length));
}

/** Trägt eine Person in der ersten Zeile einer Aufgabe ein oder, wenn sie schon dasteht, aus. */
export function togglePerson(item: string, person: Person): string {
  const [line = '', ...more] = item.split('\n');
  const found = [...withoutCode(line).matchAll(MENTION)].filter(([mention]) =>
    peopleIn(mention).some(({ key }) => key === person.key),
  );
  let next = line;
  if (found.length === 0) {
    const end = TRAILING.exec(line)?.index ?? line.trimEnd().length;
    next = `${line.slice(0, end)} ${person.mention}${line.slice(end)}`;
  }
  for (const match of found.reverse()) {
    const before = next.slice(0, match.index);
    const after = next.slice(match.index + match[0].length);
    // Von den Leerzeichen links und rechts bleibt eines.
    next = /\s$/.test(before) ? before + after.replace(/^[^\S\n]+/, '') : before + after;
    if (after.trim() === '') next = next.trimEnd();
  }
  return [next, ...more].join('\n');
}

/** Alle Zuständigen dieser Aufgaben nach Namen, jede mit ihrer Zahl an Aufgaben. */
export function countPeople(
  tasks: readonly OpenTask[],
): { readonly person: Person; readonly count: number }[] {
  const counts = new Map<string, { person: Person; count: number }>();
  for (const person of tasks.flatMap(({ people }) => people)) {
    const known = counts.get(person.key);
    if (known) known.count++;
    else counts.set(person.key, { person, count: 1 });
  }
  const compare = textComparer();
  return [...counts.values()].sort((a, b) => compare(a.person.name, b.person.name));
}

/** Wessen Aufgaben zu sehen sind: alle (`null`), die ohne Zuständige oder die einer Person. */
export type PeopleFilter = null | 'nobody' | Person;

export function matchesFilter({ people }: OpenTask, filter: PeopleFilter): boolean {
  if (filter === null) return true;
  if (filter === 'nobody') return people.length === 0;
  return people.some(({ key }) => key === filter.key);
}

/** Gespeichert als `@Name`, damit niemand mit einem anderen Wert verwechselt wird, der so heißt. */
export function storeFilter(filter: PeopleFilter): string {
  if (filter === null) return '';
  return filter === 'nobody' ? 'nobody' : `@${filter.name}`;
}

export function parseFilter(value: unknown): PeopleFilter {
  if (typeof value !== 'string') return null;
  if (value === 'nobody') return 'nobody';
  return value.length > 1 && value.startsWith('@') ? personOf(value.slice(1)) : null;
}

/** Ein Stück vom Text einer Aufgabe. */
export interface TextPart {
  readonly text: string;
  readonly isPerson: boolean;
}

/** Zerlegt den Text einer Aufgabe, damit die Zuständigen darin hervorstechen. */
export function textParts(text: string, people: readonly Person[]): TextPart[] {
  const names = people
    .flatMap(({ name, mention }) => [`@${name}`, nameMentions(mention)])
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (names.length === 0) return [{ text, isPerson: false }];
  return text
    .split(new RegExp(`(${names.join('|')})`, 'iu'))
    .map((part, index) => ({ text: part, isPerson: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}
