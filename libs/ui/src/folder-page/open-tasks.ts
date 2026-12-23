import { t } from '@mycel/i18n';
import { nameMentions, peopleIn, type Person } from './task-people';
import type { CachedMetadata, MetadataCache, Vault, VaultConfig, VaultFile } from '@mycel/core';

/** Eine offene Aufgabe (`- [ ]`) in einer Notiz. */
export interface OpenTask {
  readonly file: VaultFile;
  readonly text: string;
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

// check:texts Daten: Wochentage vor einem Datum in Notizen.
const DAY = String.raw`(?:(?:Mo|Di|Mi|Do|Fr|Sa|So|Tue|Wed|Thu|Sun)[a-zäöü]*[.,]*\s+)?(\d{4}-\d{2}-\d{2}|\d{1,2}\.\s?\d{1,2}\.\s?\d{4})(?!\d)`;
/** Ein Datum gilt am Anfang, hinter 📅 oder `due::` und hinter Wörtern wie „bis“ oder „by“. */
// check:texts Daten: Wörter vor einer Frist in Notizen.
const DUE = [
  new RegExp(`📅\\s*${DAY}`, 'u'),
  new RegExp(`\\bdue::\\s*${DAY}`, 'iu'),
  new RegExp(`^${DAY}`, 'u'),
  new RegExp(
    `(?:^|[^\\p{L}])(?:bis|fällig|Frist|Abgabe|by|due|until|deadline)(?:\\s+(?:spätestens|zum|am|by|on))*:?\\s+${DAY}`,
    'iu',
  ),
];

/** Ein Datum am Anfang samt Wochentag in Klammern und Trennzeichen dahinter. */
const LEADING_DAY = new RegExp(`^${DAY}(?:\\s*\\(\\p{L}+\\.?\\))?[\\s:,·–—-]*`, 'u');

/** Der Text ohne das Datum am Anfang; ein unmögliches bleibt stehen, damit der Tippfehler auffällt. */
export function withoutDay(text: string): string {
  const leading = LEADING_DAY.exec(text)?.[0] ?? '';
  return (dueDay(leading) && text.slice(leading.length)) || text;
}

/** Fälligkeit aus dem Text einer Aufgabe; andere Daten darin („Klausur vom …“) zählen nicht. */
export function dueDay(text: string): string | null {
  for (const pattern of DUE) {
    const found = pattern.exec(text)?.[1];
    if (!found) continue;
    const day = found.includes('-')
      ? found
      : found
          .split('.')
          .map((part) => part.trim().padStart(2, '0'))
          .reverse()
          .join('-');
    if (isRealDay(day)) return day;
  }
  return null;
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
      return metadata?.listItems?.some((item) => item.task === ' ') ? [{ file, metadata }] : [];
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
      if (task !== ' ') return [];
      const { start, end } = position;
      const item = source.slice(start.offset, end.offset);
      const text = taskText(item);
      if (text === '') return [];
      const people = peopleIn(item.split('\n')[0]!);
      return [{ file, text, due: dueDay(text), people, from: start.offset, to: end.offset }];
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
