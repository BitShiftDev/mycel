import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import { dailyNoteSettingsFromJson, getDailyNote } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import moment from 'moment';
import { DAILY_NOTES_ID } from '../daily-notes/daily-notes-plugin';
import { collectPlaces, lessonNotesStamp } from '../inbox/filing-places';
import { findInboxFolder } from '../inbox/inbox-folder';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { plannedModules, type PlannedModule } from '../today/today-content';
import type { AgendaEntry, NoteDate } from './calendar-content';
import { addDays, midnight } from './calendar-grid';
import type { SubjectPlace } from './subject-calendar';

/** Mehrere Änderungen kurz nacheinander, etwa beim Kopieren eines Ordners, zählen einmal. */
const SETTLE_MS = 60;

/**
 * Was der Kalender aus den Notizen zeigt: Vorlesungen und Klausuren der Fächer und die täglichen
 * Notizen. Er liest sie nur; geändert werden sie, wo sie stehen.
 */
@Service({ autoProvided: false })
export class CalendarNotes {
  private readonly session = inject(VaultSession);
  /** `null`, bis die Fächer zum ersten Mal ausgewertet sind. */
  private readonly modules = signal<readonly PlannedModule[] | null>(null);
  /** Zählt Änderungen an den Einstellungen der täglichen Notizen. */
  private readonly settingsVersion = signal(0);

  readonly isReady = computed(() => this.modules() !== null);
  readonly entries = computed(() => noteEntries(this.modules() ?? []));

  private readonly lessonNotes = computed(() => {
    this.session.treeVersion();
    this.session.metadataVersion();
    const vault = this.session.vault();
    return vault ? lessonNotesStamp(vault) : '';
  });

  constructor() {
    effect((onCleanup) => {
      const stop = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === DAILY_NOTES_ID) this.settingsVersion.update((count) => count + 1);
      });
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      this.session.treeVersion();
      this.lessonNotes();
      let current = true;
      const wait = setTimeout(
        () => void this.load(() => current),
        untracked(this.modules) ? SETTLE_MS : 0,
      );
      onCleanup(() => {
        current = false;
        clearTimeout(wait);
      });
    });
  }

  /** Die vorhandenen täglichen Notizen dieser Tage. */
  dailyNotes(days: readonly string[]): ReadonlyMap<string, VaultFile> {
    this.session.treeVersion();
    this.settingsVersion();
    const vault = this.session.vault();
    const config = this.session.workbench()?.config;
    if (!vault || !config) return new Map();
    const settings = dailyNoteSettingsFromJson(config.pluginOptions(DAILY_NOTES_ID));
    return new Map(
      days.flatMap((day) => {
        const note = getDailyNote(vault, settings, moment(day));
        return note ? [[day, note] as const] : [];
      }),
    );
  }

  private async load(isCurrent: () => boolean): Promise<void> {
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return;
    const inbox = findInboxFolder(vault);
    const { modules } = await collectPlaces({ vault, metadataCache, inbox, today: localDay() });
    if (isCurrent()) this.modules.set(plannedModules(modules));
  }
}

/** Vorlesungen und Klausuren mit Datum als Termine. Notizen nennen den Tag, aber keine Uhrzeit. */
export function noteEntries(modules: readonly PlannedModule[]): AgendaEntry[] {
  return modules.flatMap(({ path: folder, name, plan }) => {
    const lessons = plan.lessons.flatMap(({ number, topic, date, files }) =>
      date === null
        ? []
        : [
            noteEntry(
              {
                day: date,
                title: name,
                topic: topic
                  ? t('lessons.sessionNamed', { number, topic })
                  : t('lessons.session', { number }),
              },
              `${folder}|${number}`,
              { kind: 'lesson', folder, lessonNotes: files.notes[0]?.path ?? null },
            ),
          ],
    );
    if (plan.exam === null) return lessons;
    const exam = noteEntry({ day: plan.exam, title: name, topic: '' }, `${folder}|exam`, {
      kind: 'exam',
      folder,
      lessonNotes: null,
    });
    return [...lessons, exam];
  });
}

function noteEntry(
  { day, title, topic }: { readonly day: string; readonly title: string; readonly topic: string },
  key: string,
  note: NoteDate,
): AgendaEntry {
  return {
    id: `note|${key}`,
    calendar: null,
    note,
    isReadOnly: true,
    color: `var(--mycel-calendar-${note.kind})`,
    occurrence: {
      key,
      uid: '',
      title,
      location: topic,
      description: '',
      categories: [],
      links: [],
      cancelled: false,
      recurring: false,
      recurrence: null,
      allDay: true,
      startDay: day,
      endDay: day,
      start: midnight(day).getTime(),
      end: midnight(addDays(day, 1)).getTime(),
    },
  };
}

/**
 * Verbindet Termine aus Kalendern mit ihrem Fach. Steht derselbe auch in den Notizen, bleibt der aus
 * dem Kalender, denn nur er nennt Uhrzeit und Raum; den Weg zur Mitschrift bekommt er dazu.
 */
export function mergeEntries(
  fromNotes: readonly AgendaEntry[],
  fromCalendars: readonly AgendaEntry[],
  placeOf: (entry: AgendaEntry) => SubjectPlace | null,
): AgendaEntry[] {
  const keyOf = (day: string, folder: string, kind: string) => `${day}|${kind}|${folder}`;
  const keyOfNote = ({ note, occurrence }: AgendaEntry) =>
    note ? keyOf(occurrence.startDay, note.folder, note.kind) : '';
  const lessonNotes = new Map(
    fromNotes.map((entry) => [keyOfNote(entry), entry.note?.lessonNotes ?? null]),
  );
  const known = new Set<string>();
  const connected = fromCalendars.map((entry): AgendaEntry => {
    const { occurrence } = entry;
    const place = placeOf(entry);
    if (!place) return entry;
    const key = keyOf(occurrence.startDay, place.folder, place.kind);
    known.add(key);
    const subject = { ...place, lessonNotes: lessonNotes.get(key) ?? null };
    return { ...entry, subject };
  });
  return [...fromNotes.filter((entry) => !known.has(keyOfNote(entry))), ...connected];
}
