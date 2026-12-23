import { computed, effect, inject, Service, signal } from '@angular/core';
import type { VaultFile } from '@mycel/core';
import {
  assignmentFor,
  groupKey,
  matchFolder,
  parseCalendar,
  readSubject,
  subjectDecider,
  subjectKey,
  type AssignedKind,
  type Calendar,
  type SubjectAssignment,
  type SubjectDecision,
  type SubjectRule,
  type SubjectText,
} from '@mycel/core/calendar';
import type { CalendarDate, CalendarDates } from '@mycel/core/lessons';
import { fileIcon, localDay } from '../folder-page/folder-content';
import { collectPlaces } from '../inbox/filing-places';
import { findInboxFolder } from '../inbox/inbox-folder';
import { VaultSession } from '../session/vault-session';
import { addDays, midnight } from './calendar-grid';
import { calendarFiles, findCalendarFolder, isCalendarFile } from './calendar-files';
import {
  CALENDAR_CONFIG_ID,
  storedAssignments,
  storedRules,
  withAssignments,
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

/** Ein Termin mit dem, woran Zuordnungen und Regeln ihn erkennen. */
export interface SubjectEvent extends SubjectText {
  readonly startDay: string;
  readonly end: number;
}

/** Termine, die zusammen zugeordnet werden, weil ihre Titel dasselbe Fach nennen. */
export interface Subject {
  /** Leer, wenn der Titel kein Wort enthält; solche Termine erreichen nur Regeln. */
  readonly key: string;
  readonly title: string;
  readonly events: readonly SubjectEvent[];
  readonly dates: CalendarDates;
  /** Was für den Titel festgelegt ist. Ein Ordner, den es nicht mehr gibt, zählt nicht. */
  readonly assignment: SubjectAssignment | null;
  /** Der Ordner, der so heißt; `null` ohne eindeutigen. */
  readonly suggestion: string | null;
  /** Ob ein Ordner ähnlich heißt; sonst ist es eher ein Arzttermin als ein Fach. */
  readonly isLikely: boolean;
}

/** Wonach das Formular gerade fragt. */
export type SubjectQuestion =
  /** Nach den Terminen, die so heißen wie der angeklickte. */
  | { readonly scope: 'event'; readonly key: string }
  /** Nach allem, auch schon Zugeordnetem; in einem Kalender oder mit `null` in allen. */
  | { readonly scope: 'all'; readonly calendar: string | null }
  /** Nach allem, was in gerade hinzugefügten Kalendern noch offen ist. */
  | { readonly scope: 'new'; readonly calendars: readonly string[] };

/** Ein Termin, der zu keinem Ordner gehört. */
export interface FreeEvent {
  readonly title: string;
  readonly date: CalendarDate;
}

export interface SubjectPlace {
  readonly folder: string;
  readonly kind: AssignedKind;
}

/** Sammelt die Termine eines Fachs, während die Kalender durchlaufen werden. */
interface Collected {
  readonly title: string;
  readonly events: SubjectEvent[];
  readonly dates: Map<string, { readonly kind: AssignedKind; readonly date: CalendarDate }>;
  hasStart: boolean;
}

/**
 * Verbindet den Kalender mit den Fächern: Welche Termine zu welchem Ordner gehören, legt man je
 * Titel oder mit eigenen Regeln fest; danach liefert der Dienst je Ordner Vorlesungen, Klausuren und
 * Abgaben.
 */
@Service()
export class SubjectCalendar {
  private readonly session = inject(VaultSession);
  /** Wonach jemand gefragt hat; ohne Frage fragt das Formular nur nach naheliegenden Fächern. */
  readonly asked = signal<SubjectQuestion | null>(null);
  /** Fächer, nach denen Mycel erst beim nächsten Start wieder fragt. */
  readonly postponed = signal<ReadonlySet<string>>(new Set());
  private readonly configVersion = signal(0);
  private readonly contentVersion = signal(0);
  private readonly read = new WeakMap<VaultFile, { mtime: number; calendar: Calendar | null }>();

  private readonly options = computed(() => {
    this.configVersion();
    return this.session.workbench()?.config.pluginOptions(CALENDAR_CONFIG_ID) ?? {};
  });
  private readonly assignments = computed(() => storedAssignments(this.options()));
  readonly rules = computed(() => storedRules(this.options()));
  private readonly decide = computed(() => subjectDecider(this.assignments(), this.rules()));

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
    const { folder, kind } = this.decide()(event);
    return folder && this.session.vault()?.getFolder(folder) ? { folder, kind } : null;
  }

  /** Ob der Titel ein Wort enthält, unter dem sich der Termin zuordnen lässt. */
  hasSubject(event: SubjectText): boolean {
    return groupKey(event) !== '';
  }

  /** Öffnet die Frage nach dem Fach für diesen Termin. */
  ask(event: SubjectText): void {
    this.asked.set({ scope: 'event', key: groupKey(event) });
  }

  /** Öffnet die Frage nach allem, was in diesen neuen Kalendern steht. */
  askAboutNew(calendars: readonly string[]): void {
    if (calendars.length > 0) this.asked.set({ scope: 'new', calendars });
  }

  /** Was der Kalender je zugeordnetem Ordner sagt. */
  async dates(): Promise<ReadonlyMap<string, CalendarDates>> {
    if (this.assignments().length === 0 && this.rules().length === 0) return new Map();
    const collected = await this.collect((_, { folder }) => folder ?? null);
    return new Map([...collected].map(([folder, each]) => [folder, datesOf(each)]));
  }

  /** Termine eines Tages, die zu keinem Ordner gehören, der früheste zuerst. */
  async freeEventsOn(day: string): Promise<FreeEvent[]> {
    const vault = this.session.vault();
    if (!vault) return [];
    const events = new Map<string, FreeEvent>();
    for (const file of calendarFiles(vault)) {
      const calendar = await this.calendarOf(file);
      for (const occurrence of calendar?.occurrences(midnight(day), midnight(addDays(day, 1))) ??
        []) {
        const { title, cancelled, start, end, allDay, location, startDay } = occurrence;
        if (cancelled || this.placeOf({ ...occurrence, calendar: file.path })) continue;
        // Derselbe Termin kann in zwei Kalendern stehen, etwa als Abo und als alter Import.
        events.set(`${title}|${start}|${end}`, {
          title,
          date: { day: startDay, start, end, allDay, location },
        });
      }
    }
    return [...events.values()].sort(
      (a, b) => Number(b.date.allDay) - Number(a.date.allDay) || a.date.start - b.date.start,
    );
  }

  /** Alle Fächer im Kalender, die mit dem nächsten Termin zuerst, und die Ordner zur Auswahl. */
  async subjects(): Promise<{
    readonly subjects: readonly Subject[];
    readonly folders: SubjectFolders;
  }> {
    const folders = await this.choices();
    const paths = new Set([...folders.modules, ...folders.others].map(({ path }) => path));
    const assignments = new Map(
      this.assignments().map((each) => {
        // Ist der Ordner weg, ist die Frage wieder offen.
        const isGone = typeof each.folder === 'string' && !paths.has(each.folder);
        return [subjectKey(each.title), isGone ? { ...each, folder: undefined } : each];
      }),
    );
    const collected = await this.collect((event) => groupKey(event));
    // Was nur weit zurückliegt, muss niemand mehr zuordnen.
    const recent = [...collected].filter(([, { events }]) => events.length > 0);
    const subjects = recent.map(([key, each]): Subject => {
      // „Klausur“ allein nennt kein Fach, auch wenn ein Ordner so heißt.
      const subject = readSubject({ title: each.title, description: '' }).subject;
      // Bilder liegen oft in Ordnern, die wie die Fächer heißen; die mit Unterlagen gehen vor.
      const inModules = matchFolder(subject, folders.modules);
      const match = inModules.isKnown ? inModules : matchFolder(subject, folders.others);
      return {
        key,
        title: each.title,
        events: each.events,
        dates: datesOf(each),
        assignment: assignmentFor(assignments, each.events[0]!) ?? null,
        suggestion: match.best?.path ?? null,
        isLikely: match.isKnown,
      };
    });
    const now = Date.now();
    const next = ({ events }: Subject) =>
      events.reduce((first, { end }) => (end < now ? first : Math.min(first, end)), Infinity);
    const sorted = subjects
      .map((subject) => ({ subject, at: next(subject) }))
      .sort((a, b) =>
        a.at === b.at ? a.subject.title.localeCompare(b.subject.title) : a.at - b.at,
      );
    return { subjects: sorted.map(({ subject }) => subject), folders };
  }

  /** Speichert Zuordnungen und, wenn angegeben, alle Regeln. */
  async assign(
    added: readonly SubjectAssignment[],
    rules: readonly SubjectRule[] = this.rules(),
  ): Promise<void> {
    const config = this.session.workbench()?.config;
    if (!config) return;
    const before = storedAssignments(config.pluginOptions(CALENDAR_CONFIG_ID));
    await config.updatePluginOptions(CALENDAR_CONFIG_ID, {
      subjects: withAssignments(before, added),
      rules,
    });
  }

  /** Termine aller Kalender, zusammengefasst nach dem, was `groupOf` liefert. */
  private async collect(
    groupOf: (event: SubjectText, decision: SubjectDecision) => string | null,
  ): Promise<Map<string, Collected>> {
    const groups = new Map<string, Collected>();
    const vault = this.session.vault();
    if (!vault) return groups;
    const decide = this.decide();
    const now = Date.now();
    const [first, last] = [now - RANGE_DAYS * DAY_MS, now + RANGE_DAYS * DAY_MS];
    for (const file of calendarFiles(vault)) {
      const calendar = await this.calendarOf(file);
      const occurrences = calendar?.occurrences(new Date(0), new Date(last)) ?? [];
      const begin = occurrences[0]?.start ?? 0;
      const seen = new Set<string>();
      for (const occurrence of occurrences) {
        if (occurrence.cancelled) continue;
        const event: SubjectEvent = { ...occurrence, calendar: file.path };
        const decision = decide(event);
        const { kind } = decision;
        const group = groupOf(event, decision);
        if (group === null) continue;
        const known: Collected = groups.get(group) ?? {
          title: readSubject(event).subject || event.title,
          events: [],
          dates: new Map(),
          hasStart: false,
        };
        groups.set(group, known);
        if (kind === 'lesson' && !seen.has(group)) {
          seen.add(group);
          if (occurrence.start - begin > START_MARGIN_DAYS * DAY_MS) known.hasStart = true;
        }
        const { start, end, allDay, location, startDay: day } = occurrence;
        if (end < first) continue;
        known.events.push(event);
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
  const of = (kind: AssignedKind) => all.flatMap((each) => (each.kind === kind ? each.date : []));
  return { lessons: of('lesson'), exams: of('exam'), submissions: of('submission'), hasStart };
}
