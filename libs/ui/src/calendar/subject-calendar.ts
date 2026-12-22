import { computed, effect, inject, Service, signal } from '@angular/core';
import type { VaultFile } from '@mycel/core';
import {
  matchFolder,
  parseCalendar,
  readSubject,
  subjectKey,
  type Calendar,
  type CalendarOccurrence,
  type SubjectEventKind,
} from '@mycel/core/calendar';
import type { CalendarDate, CalendarDates } from '@mycel/core/lessons';
import { fileIcon, localDay } from '../folder-page/folder-content';
import { collectPlaces } from '../inbox/filing-places';
import { findInboxFolder } from '../inbox/inbox-folder';
import { VaultSession } from '../session/vault-session';
import { calendarFiles, findCalendarFolder, isCalendarFile } from './calendar-files';
import {
  CALENDAR_CONFIG_ID,
  storedAssignments,
  withAssignments,
  type SubjectAssignment,
} from './subject-assignments';

const DAY_MS = 86_400_000;
/** Weiter weg liegt nichts, was auf „Heute“ oder einer Ordnerseite hilft. */
const RANGE_DAYS = 400;
/** So viel früher als die erste Vorlesung muss ein Kalender beginnen, um ihren Anfang zu zeigen. */
const START_MARGIN_DAYS = 28;

/** Ein Ordner, dem ein Fach zugeordnet werden kann. */
export interface SubjectFolder {
  readonly path: string;
  readonly name: string;
}

export interface SubjectFolders {
  /** Ordner mit Terminen oder Unterlagen. */
  readonly modules: readonly SubjectFolder[];
  readonly others: readonly SubjectFolder[];
}

/** Ein Fach aus dem Kalender. */
export interface Subject {
  readonly key: string;
  readonly title: string;
  readonly dates: CalendarDates;
  /** Der zugeordnete Ordner, sonst der, der so heißt; `null` ohne eindeutigen. */
  readonly folder: string | null;
  /** Ob jemand entschieden hat, wohin es gehört. */
  readonly isDecided: boolean;
  /** Ob ein Ordner ähnlich heißt; sonst ist es eher ein Arzttermin als ein Fach. */
  readonly isLikely: boolean;
}

/** Was von einem Termin sagt, um welches Fach es geht. */
export type SubjectText = Pick<CalendarOccurrence, 'title' | 'description'>;

export interface SubjectPlace {
  readonly folder: string;
  readonly kind: SubjectEventKind;
}

/** Sammelt die Termine eines Fachs, während die Kalender durchlaufen werden. */
interface Collected {
  title: string;
  readonly dates: Map<string, { readonly kind: SubjectEventKind; readonly date: CalendarDate }>;
  hasStart: boolean;
}

/**
 * Verbindet den Kalender mit den Fächern: Welcher Ordner zu welchem Fach gehört, bestätigt man
 * einmal; danach liefert der Dienst je Ordner Vorlesungen, Klausuren und Abgaben.
 */
@Service()
export class SubjectCalendar {
  private readonly session = inject(VaultSession);
  /** Das Fach, nach dem jemand aus einem Termin heraus fragt; das Formular zeigt dann nur dieses. */
  readonly asked = signal<string | null>(null);
  /** Fächer, nach denen Mycel erst beim nächsten Start wieder fragt. */
  readonly postponed = signal<ReadonlySet<string>>(new Set());
  private readonly configVersion = signal(0);
  private readonly contentVersion = signal(0);
  private readonly read = new WeakMap<VaultFile, { mtime: number; calendar: Calendar | null }>();

  private readonly assignments = computed(() => {
    this.configVersion();
    const config = this.session.workbench()?.config;
    return storedAssignments(config?.pluginOptions(CALENDAR_CONFIG_ID) ?? {});
  });

  /** Zugeordneter Ordner je Fach. */
  private readonly folders = computed<ReadonlyMap<string, string>>(
    () =>
      new Map(
        this.assignments().flatMap(({ title, folder }) =>
          folder === null ? [] : [[subjectKey(title), folder] as const],
        ),
      ),
  );

  /** Ändert sich, wenn sich Termine oder Zuordnungen geändert haben können. */
  readonly version = computed(
    () => `${this.configVersion()}|${this.contentVersion()}|${this.session.treeVersion()}`,
  );

  constructor() {
    effect((onCleanup) => {
      const stopConfig = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === CALENDAR_CONFIG_ID) this.configVersion.update((count) => count + 1);
      });
      const stopVault = this.session.vault()?.on(({ type, entry }) => {
        if (type === 'modify' && isCalendarFile(entry)) this.contentVersion.update((n) => n + 1);
      });
      onCleanup(() => {
        stopConfig?.();
        stopVault?.();
      });
    });
  }

  /** Zu welchem Ordner ein Termin gehört und was er dort ist; `null` ohne Zuordnung. */
  placeOf(event: SubjectText): SubjectPlace | null {
    const { subject, kind } = readSubject(event);
    const folder = this.folders().get(subjectKey(subject));
    return folder && this.session.vault()?.getFolder(folder) ? { folder, kind } : null;
  }

  /** Ob der Titel überhaupt ein Fach nennt; „Klausur“ allein tut es nicht. */
  hasSubject(event: SubjectText): boolean {
    return subjectKey(readSubject(event).subject) !== '';
  }

  /** Öffnet die Frage nach dem Fach für diesen Termin. */
  ask(event: SubjectText): void {
    this.asked.set(subjectKey(readSubject(event).subject));
  }

  /** Was der Kalender je zugeordnetem Ordner sagt. */
  async dates(): Promise<ReadonlyMap<string, CalendarDates>> {
    const folders = this.folders();
    if (folders.size === 0) return new Map();
    const collected = await this.collect((key) => folders.get(key) ?? null);
    return new Map([...collected].map(([folder, each]) => [folder, datesOf(each)]));
  }

  /** Alle Fächer im Kalender, die mit dem nächsten Termin zuerst, und die Ordner zur Auswahl. */
  async subjects(): Promise<{
    readonly subjects: readonly Subject[];
    readonly folders: SubjectFolders;
  }> {
    const folders = await this.choices();
    const paths = new Set([...folders.modules, ...folders.others].map(({ path }) => path));
    const decided = new Map(
      this.assignments()
        // Ist der Ordner weg, ist die Frage wieder offen.
        .filter(({ folder }) => folder === null || paths.has(folder))
        .map(({ title, folder }) => [subjectKey(title), folder]),
    );
    const collected = await this.collect((key) => key);
    const subjects = [...collected].map(([key, each]): Subject => {
      // Bilder liegen oft in Ordnern, die wie die Fächer heißen; die mit Unterlagen gehen vor.
      const inModules = matchFolder(each.title, folders.modules);
      const match = inModules.isKnown ? inModules : matchFolder(each.title, folders.others);
      return {
        key,
        title: each.title,
        dates: datesOf(each),
        folder: decided.has(key) ? decided.get(key)! : (match.best?.path ?? null),
        isDecided: decided.has(key),
        isLikely: match.isKnown,
      };
    });
    const now = Date.now();
    const next = ({ dates: { lessons, exams, submissions } }: Subject) =>
      Math.min(
        ...[...lessons, ...exams, ...submissions].map(({ end }) => (end < now ? Infinity : end)),
      );
    const sorted = subjects
      .map((subject) => ({ subject, at: next(subject) }))
      .sort((a, b) =>
        a.at === b.at ? a.subject.title.localeCompare(b.subject.title) : a.at - b.at,
      );
    return { subjects: sorted.map(({ subject }) => subject), folders };
  }

  async assign(added: readonly SubjectAssignment[]): Promise<void> {
    const config = this.session.workbench()?.config;
    if (!config) return;
    const before = storedAssignments(config.pluginOptions(CALENDAR_CONFIG_ID));
    await config.updatePluginOptions(CALENDAR_CONFIG_ID, {
      subjects: withAssignments(before, added),
    });
  }

  /** Termine aller Kalender, zusammengefasst nach dem, was `groupOf` zum Fach liefert. */
  private async collect(groupOf: (key: string) => string | null): Promise<Map<string, Collected>> {
    const groups = new Map<string, Collected>();
    const vault = this.session.vault();
    if (!vault) return groups;
    const now = Date.now();
    const [first, last] = [now - RANGE_DAYS * DAY_MS, now + RANGE_DAYS * DAY_MS];
    for (const file of calendarFiles(vault)) {
      const calendar = await this.calendarOf(file);
      const occurrences = calendar?.occurrences(new Date(0), new Date(last)) ?? [];
      const begin = occurrences[0]?.start ?? 0;
      const seen = new Set<string>();
      for (const occurrence of occurrences) {
        if (occurrence.cancelled) continue;
        const { subject, kind } = readSubject(occurrence);
        const key = subjectKey(subject);
        const group = key === '' ? null : groupOf(key);
        if (group === null) continue;
        const known = groups.get(group) ?? { title: subject, dates: new Map(), hasStart: false };
        groups.set(group, known);
        if (kind === 'lesson' && !seen.has(group)) {
          seen.add(group);
          if (occurrence.start - begin > START_MARGIN_DAYS * DAY_MS) known.hasStart = true;
        }
        const { start, end, allDay, location, startDay: day } = occurrence;
        if (end < first) continue;
        // Derselbe Termin kann in zwei Kalendern stehen, etwa als Abo und als alter Import.
        known.dates.set(`${kind}|${start}|${end}`, {
          kind,
          date: { day, start, end, allDay, location },
        });
      }
    }
    return groups;
  }

  private async calendarOf(file: VaultFile): Promise<Calendar | null> {
    const { mtime } = file.stat;
    const known = this.read.get(file);
    if (known?.mtime === mtime) return known.calendar;
    // Eine beschädigte Datei nennt der Kalender selbst.
    const text = await this.session
      .vault()
      ?.cachedRead(file)
      .catch(() => '');
    let calendar: Calendar | null = null;
    try {
      calendar = parseCalendar(text ?? '');
    } catch {
      calendar = null;
    }
    this.read.set(file, { mtime, calendar });
    return calendar;
  }

  private async choices(): Promise<SubjectFolders> {
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return { modules: [], others: [] };
    const inbox = findInboxFolder(vault);
    const calendars = findCalendarFolder(vault)?.path;
    const found = await collectPlaces({ vault, metadataCache, inbox, today: localDay() });
    const isImages = (files: readonly { readonly extension: string }[]) =>
      files.length > 0 && files.every(({ extension }) => fileIcon(extension) === 'image');
    return {
      modules: found.modules.filter(({ path }) => path !== '/'),
      others: found.folders.filter(({ path, files }) => path !== calendars && !isImages(files)),
    };
  }
}

function datesOf({ dates, hasStart }: Collected): CalendarDates {
  const all = [...dates.values()].sort((a, b) => a.date.start - b.date.start);
  const of = (kind: SubjectEventKind) =>
    all.flatMap((each) => (each.kind === kind ? each.date : []));
  return { lessons: of('lesson'), exams: of('exam'), submissions: of('submission'), hasStart };
}
