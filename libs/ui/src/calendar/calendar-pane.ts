import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { Menu } from '@mycel/api-v2';
import { describeError, type VaultFile } from '@mycel/core';
import { parseCalendar, type Calendar } from '@mycel/core/calendar';
import { localDay, longDay } from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { carriesFiles, droppedFiles } from '../inbox/dropped-files';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { CalendarActions } from './calendar-actions';
import {
  agendaMonths,
  calendarColors,
  dayTitle,
  fullTimeText,
  timeText,
  type AgendaEntry,
} from './calendar-content';
import {
  CALENDAR_FOLDER_NAME,
  calendarFiles,
  findCalendarFolder,
  isCalendarFile,
} from './calendar-files';

const CONFIG_ID = 'calendar';
/** So viele Monate zeigt die Liste zuerst und je Klick auf „Weitere Termine“ zusätzlich. */
const MONTHS_AHEAD = 3;
const MINUTE_MS = 60_000;

/** Eine gelesene Datei; `calendar` fehlt, wenn sie sich nicht lesen lässt. */
interface LoadedCalendar {
  readonly file: VaultFile;
  readonly mtime: number;
  readonly calendar: Calendar | null;
  readonly problem: string;
}

/** Inhalt des Kalenders: die Kalender zum Ein- und Ausblenden und ihre Termine als Liste. */
@Component({
  selector: 'my-calendar-pane',
  imports: [Icon],
  templateUrl: './calendar-pane.html',
  styleUrl: './calendar-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar' },
})
export class CalendarPane {
  private readonly session = inject(VaultSession);
  private readonly actions = inject(CalendarActions);

  protected readonly isBusy = this.actions.busy;
  protected readonly isOver = signal(false);
  /** Termin, dessen Einzelheiten offen sind. */
  protected readonly openEntry = signal<string | null>(null);
  private readonly today = signal(localDay());
  private readonly monthsAhead = signal(MONTHS_AHEAD);
  private readonly monthsBack = signal(0);
  /** Zählt Änderungen am Inhalt von Kalenderdateien; der Dateibaum meldet nur neue und gelöschte. */
  private readonly contentVersion = signal(0);
  private readonly configVersion = signal(0);
  /** `null`, bis die Dateien zum ersten Mal gelesen sind. */
  private readonly loaded = signal<readonly LoadedCalendar[] | null>(null);
  /** Dasselbe ohne Signal, damit das Lesen sich nicht selbst anstößt. */
  private lastLoaded: readonly LoadedCalendar[] = [];

  protected readonly isReady = computed(() => this.loaded() !== null);
  protected readonly folderName = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return (vault && findCalendarFolder(vault)?.name) ?? CALENDAR_FOLDER_NAME;
  });

  private readonly hidden = computed<ReadonlySet<string>>(() => {
    this.configVersion();
    const value = this.session.workbench()?.config.pluginOptions(CONFIG_ID)['hidden'];
    return new Set(Array.isArray(value) ? value.filter((path) => typeof path === 'string') : []);
  });

  protected readonly calendars = computed(() => {
    const loaded = this.loaded() ?? [];
    const colors = calendarColors(loaded.map(({ file }) => file));
    return loaded.map(({ file, calendar, problem }) => ({
      file,
      calendar,
      problem,
      color: colors.get(file.path) ?? '',
      isShown: !this.hidden().has(file.path),
    }));
  });
  protected readonly problems = computed(() => this.calendars().filter(({ problem }) => problem));

  private readonly firstDay = computed(() => shiftMonths(this.today(), -this.monthsBack()));
  private readonly endDay = computed(() => shiftMonths(this.today(), this.monthsAhead()));
  protected readonly until = computed(() => longDay(this.endDay()));

  protected readonly months = computed(() => {
    const [from, to] = [midnight(this.firstDay()), midnight(this.endDay())];
    const today = this.today();
    const entries = this.calendars().flatMap(({ file, calendar, color, isShown }) =>
      calendar && isShown
        ? calendar.occurrences(from, to).map((occurrence): AgendaEntry => ({
            id: `${file.path}|${occurrence.key}`,
            calendar: file.basename,
            color,
            occurrence,
          }))
        : [],
    );
    return agendaMonths(entries, this.firstDay()).map(({ title, days }) => ({
      title,
      days: days.map(({ day, entries: list }) => ({
        day,
        ...dayTitle(day, today),
        entries: list.map((entry) => ({ ...entry, time: timeText(entry.occurrence, day) })),
      })),
    }));
  });

  protected readonly fullTime = fullTimeText;

  constructor() {
    // Um Mitternacht beginnt auf der offenen Seite ein neuer Tag.
    const timer = setInterval(() => this.today.set(localDay()), MINUTE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect((onCleanup) => {
      const stop = this.session.vault()?.on(({ type, entry }) => {
        if (type === 'modify' && isCalendarFile(entry)) this.contentVersion.update((n) => n + 1);
      });
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      const stop = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === CONFIG_ID) this.configVersion.update((count) => count + 1);
      });
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      this.session.treeVersion();
      this.contentVersion();
      let current = true;
      onCleanup(() => (current = false));
      void this.load(() => current);
    });
  }

  protected toggleCalendar(file: VaultFile): void {
    const config = this.session.workbench()?.config;
    const document = this.session.workbench()?.document;
    if (!config || !document) return;
    const hidden = new Set(this.hidden());
    if (!hidden.delete(file.path)) hidden.add(file.path);
    // Pfade, die es nicht mehr gibt, sammeln sich sonst an.
    const known = this.calendars().map(({ file: { path } }) => path);
    config
      .updatePluginOptions(CONFIG_ID, { hidden: known.filter((path) => hidden.has(path)) })
      .catch((error: unknown) => showError(document, 'Die Auswahl ließ sich nicht merken', error));
  }

  protected toggleEntry(id: string): void {
    this.openEntry.update((open) => (open === id ? null : id));
  }

  protected showLater(): void {
    this.monthsAhead.update((months) => months + MONTHS_AHEAD);
  }

  protected showEarlier(): void {
    this.monthsBack.update((months) => months + 1);
  }

  protected showMenu(file: VaultFile, event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const menu = new Menu(workbench.icons);
    workbench.fileMenus.contribute(menu, { entry: file, source: 'file-explorer-context-menu' });
    menu.showAtMouseEvent(event);
  }

  protected dragOver(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.isOver.set(true);
  }

  protected dragLeave(event: DragEvent): void {
    const area = event.currentTarget as HTMLElement;
    if (!area.contains(event.relatedTarget as Node | null)) this.isOver.set(false);
  }

  protected drop(event: DragEvent): void {
    this.isOver.set(false);
    if (!carriesFiles(event)) return;
    event.preventDefault();
    void this.actions.import(droppedFiles(event));
  }

  protected pick(input: HTMLInputElement): void {
    void this.actions.import({ files: [...(input.files ?? [])], folders: 0 });
    // Sonst meldet der Browser dieselbe Datei beim nächsten Mal nicht.
    input.value = '';
  }

  private async load(isCurrent: () => boolean): Promise<void> {
    const vault = this.session.vault();
    if (!vault) return;
    const known = new Map(this.lastLoaded.map((entry) => [entry.file, entry]));
    const loaded: LoadedCalendar[] = [];
    for (const file of calendarFiles(vault)) {
      const { mtime } = file.stat;
      const before = known.get(file);
      if (before?.mtime === mtime) {
        loaded.push(before);
        continue;
      }
      try {
        const calendar = parseCalendar(await vault.cachedRead(file));
        loaded.push({ file, mtime, calendar, problem: '' });
      } catch (error) {
        loaded.push({ file, mtime, calendar: null, problem: describeError(error) });
      }
    }
    if (!isCurrent()) return;
    this.lastLoaded = loaded;
    this.loaded.set(loaded);
  }
}

function midnight(day: string): Date {
  return new Date(`${day}T00:00`);
}

/** Derselbe Tag einige Monate später oder früher; den 31. gibt es nicht überall. */
function shiftMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(year, month + months, 0).getDate();
  return localDay(new Date(year, month - 1 + months, Math.min(date, lastDay)));
}
