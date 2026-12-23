import { templatesSettingsFromJson } from '@mycel/api-v2';
import { currentLanguage, t, type Language } from '@mycel/i18n';
import { TEMPLATES_ID } from '../templates/templates-id';
import { nameMentions, peopleIn, type Person } from './task-people';
import type { CachedMetadata, MetadataCache, Vault, VaultConfig, VaultFile } from '@mycel/core';

/** Eine offene (`- [ ]`) oder begonnene (`- [/]`) Aufgabe in einer Notiz. */
export interface OpenTask {
  readonly file: VaultFile;
  readonly text: string;
  /** Ob sie schon in Arbeit ist. */
  readonly isStarted: boolean;
  /** Tag, bis zu dem sie erledigt sein soll (`2026-10-25`); `null`, wenn keiner dabeisteht. */
  readonly due: string | null;
  /** Wer zuständig ist, siehe {@link peopleIn}. */
  readonly people: readonly Person[];
  /** Bereich des Listenpunkts in der Notiz. */
  readonly from: number;
  readonly to: number;
}

/** Aufgaben einer Fälligkeit, in der Reihenfolge, in der man sie angeht. */
export interface TaskGroup {
  readonly kind: 'overdue' | 'today' | 'upcoming' | 'undated';
  /** Überschrift in der Sprache der Oberfläche. */
  readonly name: string;
  readonly tasks: readonly OpenTask[];
}

/** Einstellungsdatei der Aufgabenlisten: `.mycel/tasks.json`. */
export const TASKS_CONFIG_ID = 'tasks';
/**
 * Solange nichts eingestellt ist: Archiviertes sowie Probeklausuren und Lernfragen, deren Kästchen
 * man beim Lernen immer wieder abhakt. Sie verdeckten sonst alles, was wirklich ansteht.
 */
// check:texts Daten: Namen von Ordnern und Notizen im Vault.
export const DEFAULT_EXCLUDED: readonly string[] = ['_Archiv', 'Feynman-Aufträge', 'Probeklausur'];

/** Wie viele Notizen gleichzeitig gelesen werden. */
const BATCH = 16;
/** Wie viele Aufgaben je Gruppe zuerst zu sehen sind; der Rest kommt auf Wunsch. */
const FIRST: Readonly<Record<TaskGroup['kind'], number>> = {
  overdue: 3,
  today: 8,
  upcoming: 4,
  undated: 6,
};
/** Ohne Datum je Notiz nur wenige: Eine lange Checkliste verdeckte sonst alle anderen. */
const FIRST_PER_NOTE = 3;

function isOpen(task: string | undefined): boolean {
  return task !== undefined && OPEN.has(task);
}

/** Der Text eines Listenpunkts ohne Kästchen und Auszeichnung, nur die erste Zeile. */
export function taskText(source: string): string {
  const [line = ''] = source.split('\n');
  return nameMentions(line)
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+\[.\]\s*/, '')
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|==|~~|`/g, '')
    .replace(/\s+\^[\w-]+\s*$/, '')
    .trim();
}

/** Zeichen einer Aufgabe, die noch zu tun ist. */
const OPEN = new Set([' ', '/']);

// check:texts Daten: Wochentage vor einem Datum in Notizen.
const WEEKDAY = String.raw`(?:(?:Mo|Di|Mi|Do|Fr|Sa|So|Tue|Wed|Thu|Sun)[a-zäöü]*[.,]*\s+)?`;
const DAY = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}\.\s?\d{1,2}\.\s?\d{4}`;
// check:texts Daten: englische Monate in Notizen.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`;
/**
 * `12/24/2026`, `Dec 24, 2026` und `24 December 2026`. Nur auf Englisch: Auf Deutsch wäre bei
 * `03/12/2026` offen, ob der Monat vorn steht.
 */
const ENGLISH_DAY = String.raw`\d{1,2}/\d{1,2}/\d{4}|${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+${MONTH},?\s+\d{4}`;

interface DayPatterns {
  readonly due: readonly RegExp[];
  /** Ein Datum am Anfang samt Wochentag in Klammern und Trennzeichen dahinter. */
  readonly leading: RegExp;
}

// check:texts Daten: Wörter vor einer Frist in Notizen.
const BEFORE_DAY =
  '(?:bis|fällig|Frist|Abgabe|by|due|until|deadline)(?:\\s+(?:spätestens|zum|am|by|on))*';

function dayPatterns(days: string): DayPatterns {
  const day = `${WEEKDAY}(${days})(?!\\d)`;
  return {
    // Ein Datum gilt am Anfang, hinter 📅 oder `due::` und hinter Wörtern wie „bis“ oder „by“.
    due: [
      new RegExp(`📅\\s*${day}`, 'u'),
      new RegExp(`\\bdue::\\s*${day}`, 'iu'),
      new RegExp(`^${day}`, 'u'),
      new RegExp(`(?:^|[^\\p{L}])${BEFORE_DAY}:?\\s+${day}`, 'iu'),
    ],
    leading: new RegExp(`^${day}(?:\\s*\\(\\p{L}+\\.?\\))?[\\s:,·–—-]*`, 'u'),
  };
}

const PATTERNS: Readonly<Record<Language, DayPatterns>> = {
  de: dayPatterns(DAY),
  en: dayPatterns(`${DAY}|${ENGLISH_DAY}`),
};

/** Der Text ohne das Datum am Anfang; ein unmögliches bleibt stehen, damit der Tippfehler auffällt. */
export function withoutDay(text: string, language = currentLanguage()): string {
  const leading = PATTERNS[language].leading.exec(text)?.[0] ?? '';
  return (dueDay(leading, language) && text.slice(leading.length)) || text;
}

/** Fälligkeit aus dem Text einer Aufgabe; andere Daten darin („Klausur vom …“) zählen nicht. */
export function dueDay(text: string, language = currentLanguage()): string | null {
  for (const pattern of PATTERNS[language].due) {
    const found = pattern.exec(text)?.[1];
    const day = found === undefined ? null : isoDay(found);
    if (day !== null && isRealDay(day)) return day;
  }
  return null;
}

/** Ein gefundenes Datum als `2026-12-24`. */
function isoDay(found: string): string {
  if (/^\d{4}-/.test(found)) return found;
  const [first = '', second = '', year = ''] = found.match(/\d+|\p{L}{3,}/gu) ?? [];
  const join = (month: string | number, day: string) =>
    [year, String(month).padStart(2, '0'), day.padStart(2, '0')].join('-');
  if (found.includes('/')) return join(first, second);
  const monthOf = (name: string) =>
    MONTHS.findIndex((month) => name.toLowerCase().startsWith(month.toLowerCase())) + 1;
  if (monthOf(first) > 0) return join(monthOf(first), second);
  return join(monthOf(second) || second, first);
}

/** Den 31. Februar nähme JavaScript als 3. März. */
function isRealDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** Was die Aufgabenlisten auslassen, aus der Einstellungsdatei. */
export function excludedTasks(config: VaultConfig): readonly string[] {
  const { excluded } = config.pluginOptions(TASKS_CONFIG_ID);
  if (!Array.isArray(excluded)) return DEFAULT_EXCLUDED;
  return excluded.filter((entry): entry is string => typeof entry === 'string' && entry !== '');
}

/** Der Ordner der Vorlagen, wie {@link isExcluded} ihn versteht. */
export function templatePaths(config: VaultConfig): readonly string[] {
  const { folder } = templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));
  return folder === '' ? [] : [`/${folder}`];
}

/**
 * Ob eine Notiz ausgelassen wird. Ein Eintrag ohne `/` trifft jeden Ordner und jede Notiz, deren
 * Name damit beginnt; mit `/` ist er ein Pfad ab dem Stamm.
 */
export function isExcluded(path: string, excluded: readonly string[]): boolean {
  const lower = path.toLowerCase();
  const names = lower.split('/');
  return excluded.some((entry) => {
    const wanted = entry.toLowerCase().replace(/\/+$/, '');
    if (!entry.includes('/')) return names.some((name) => name.startsWith(wanted));
    const own = wanted.replace(/^\/+/, '');
    return lower === own || lower.startsWith(`${own}/`);
  });
}

/**
 * Liest offene Aufgaben aus Notizen. Wo sie stehen, sagt der Index; ihr Text kommt aus der Datei,
 * und solange der Index eine Notiz nicht neu einliest, nur einmal.
 */
export class TaskReader {
  private readonly known = new WeakMap<CachedMetadata, readonly OpenTask[]>();

  /** Alle Aufgaben in der Reihenfolge der Notizen; `null`, wenn der Aufruf überholt ist. */
  async read(
    files: readonly VaultFile[],
    vault: Vault,
    metadataCache: MetadataCache,
    isCurrent: () => boolean,
  ): Promise<readonly OpenTask[] | null> {
    const notes = files.flatMap((file) => {
      const metadata = metadataCache.getFileCache(file);
      return metadata?.listItems?.some(({ task }) => isOpen(task)) ? [{ file, metadata }] : [];
    });
    const tasks: OpenTask[] = [];
    for (let start = 0; start < notes.length; start += BATCH) {
      const batch = notes.slice(start, start + BATCH);
      const found = await Promise.all(
        batch.map(({ file, metadata }) => this.tasksOf(file, metadata, vault)),
      );
      if (!isCurrent()) return null;
      tasks.push(...found.flat());
    }
    return tasks;
  }

  private async tasksOf(
    file: VaultFile,
    metadata: CachedMetadata,
    vault: Vault,
  ): Promise<readonly OpenTask[]> {
    const known = this.known.get(metadata);
    if (known) return known;
    // Eine unlesbare Notiz fehlt in der Liste, bis sie sich lesen lässt.
    const source = await vault.cachedRead(file).catch(() => null);
    if (source === null) return [];
    const tasks = (metadata.listItems ?? []).flatMap(({ task, position }): OpenTask[] => {
      if (!isOpen(task)) return [];
      const { start, end } = position;
      const item = source.slice(start.offset, end.offset);
      const text = taskText(item);
      if (text === '') return [];
      const people = peopleIn(item.split('\n')[0]!);
      return [
        {
          file,
          text,
          isStarted: task === '/',
          due: dueDay(text),
          people,
          from: start.offset,
          to: end.offset,
        },
      ];
    });
    this.known.set(metadata, tasks);
    return tasks;
  }
}

/** Ordnet nach Fälligkeit: Überfälliges vom Jüngsten an, Kommendes vom Nächsten an. */
export function groupTasks(tasks: readonly OpenTask[], today: string): TaskGroup[] {
  const dated = tasks
    .filter((task): task is OpenTask & { readonly due: string } => task.due !== null)
    .sort((a, b) => a.due.localeCompare(b.due));
  const groups: TaskGroup[] = [
    {
      kind: 'overdue',
      name: t('openTasks.overdue'),
      tasks: dated.filter(({ due }) => due < today).reverse(),
    },
    { kind: 'today', name: t('openTasks.today'), tasks: dated.filter(({ due }) => due === today) },
    {
      kind: 'upcoming',
      name: t('openTasks.upcoming'),
      tasks: dated.filter(({ due }) => due > today),
    },
    {
      kind: 'undated',
      name: t('openTasks.undated'),
      tasks: tasks.filter(({ due }) => due === null),
    },
  ];
  return groups.filter((group) => group.tasks.length > 0);
}

/** Was von den Gruppen zu sehen ist; `extra` zählt, wie viele man je Gruppe dazugeholt hat. */
export function shownTasks(
  groups: readonly TaskGroup[],
  extra: number,
): { readonly groups: readonly TaskGroup[]; readonly more: number } {
  const shown = groups.map(({ kind, name, tasks }) => ({
    kind,
    name,
    tasks: (kind === 'undated' && extra === 0 ? fewPerNote(tasks) : tasks).slice(
      0,
      FIRST[kind] + extra,
    ),
  }));
  const count = (all: readonly TaskGroup[]) =>
    all.reduce((sum, each) => sum + each.tasks.length, 0);
  return { groups: shown, more: count(groups) - count(shown) };
}

function fewPerNote(tasks: readonly OpenTask[]): OpenTask[] {
  const counts = new Map<VaultFile, number>();
  return tasks.filter(({ file }) => {
    const count = (counts.get(file) ?? 0) + 1;
    counts.set(file, count);
    return count <= FIRST_PER_NOTE;
  });
}
