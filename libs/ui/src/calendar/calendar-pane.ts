import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { Menu, readCurrent } from '@mycel/api-v2';
import { describeError, type VaultFile } from '@mycel/core';
import { parseCalendar, readEvent, type Calendar, type EventDraft } from '@mycel/core/calendar';
import { localDay, longDay } from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { carriesFiles, droppedFiles } from '../inbox/dropped-files';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { CalendarActions } from './calendar-actions';
import {
  agendaMonths,
  calendarColors,
  checkedText,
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
  type EventPlace,
} from './calendar-files';
import { CalendarSubscriptions } from './calendar-subscriptions';
import { newDraft } from './event-draft';
import { EventForm } from './event-form';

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

/** Das Feld für den Link eines Abos. */
interface LinkForm {
  /** Das Abo, das einen neuen Link bekommt; `null` für ein neues. */
  readonly id: string | null;
  readonly label: string;
}

/** Das offene Formular für einen Termin. */
interface EventEditing {
  /** Der Termin, unter dem es steht; `null` für einen neuen, dann steht es oben. */
  readonly entry: string | null;
  readonly place: EventPlace | null;
  readonly heading: string;
  readonly draft: EventDraft;
}

/** Inhalt des Kalenders: die Kalender zum Ein- und Ausblenden und ihre Termine als Liste. */
@Component({
  selector: 'my-calendar-pane',
  imports: [EventForm, Icon],
  templateUrl: './calendar-pane.html',
  styleUrl: './calendar-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar' },
})
export class CalendarPane {
  private readonly session = inject(VaultSession);
  private readonly actions = inject(CalendarActions);
  private readonly subscriptions = inject(CalendarSubscriptions);

  protected readonly isBusy = this.actions.busy;
  protected readonly isChecking = this.subscriptions.isChecking;
  protected readonly linkForm = signal<LinkForm | null>(null);
  protected readonly linkProblem = signal('');
  protected readonly isSubscribing = signal(false);
  protected readonly editing = signal<EventEditing | null>(null);
  private readonly linkInput = viewChild<ElementRef<HTMLInputElement>>('linkInput');
  protected readonly isOver = signal(false);
  /** Termin, dessen Einzelheiten offen sind. */
  protected readonly openEntry = signal<string | null>(null);
  private readonly today = signal(localDay());
  private readonly monthsAhead = signal(MONTHS_AHEAD);
  private readonly monthsBack = signal(0);
  /** Zählt Änderungen am Inhalt von Kalenderdateien; der Dateibaum meldet nur neue und gelöschte. */
  private readonly contentVersion = signal(0);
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
    const value = this.subscriptions.options()['hidden'];
    return new Set(Array.isArray(value) ? value.filter((path) => typeof path === 'string') : []);
  });

  protected readonly calendars = computed(() => {
    const loaded = this.loaded() ?? [];
    // Die ältesten wählen zuerst, sonst nähme ein neuer Kalender einem vorhandenen die Farbe.
    const byAge = loaded.map(({ file }) => file).sort((x, y) => x.stat.ctime - y.stat.ctime);
    const colors = calendarColors(byAge);
    const subscriptions = new Map(this.subscriptions.all().map((each) => [each.path, each]));
    return loaded.map(({ file, calendar, problem }) => ({
      file,
      calendar,
      problem,
      color: colors.get(file.path) ?? '',
      isShown: !this.hidden().has(file.path),
      subscription: subscriptions.get(file.path) ?? null,
    }));
  });
  protected readonly problems = computed(() => this.calendars().filter(({ problem }) => problem));
  /** Abos, deren letzter Abruf nicht ging, mit dem Stand, den der Kalender deshalb zeigt. */
  protected readonly outdated = computed(() =>
    this.calendars().flatMap(({ file, subscription }) =>
      subscription && (subscription.problem || subscription.needsLink)
        ? [{ file, ...subscription, since: checkedText(subscription.checkedAt, this.today()) }]
        : [],
    ),
  );
  /** Wann alle Abos zuletzt aktuell waren; `null`, wenn es keins abzurufen gibt. */
  protected readonly checked = computed(() => {
    const times = this.subscriptions
      .all()
      .filter(({ needsLink }) => !needsLink)
      .map(({ checkedAt }) => checkedAt);
    if (times.length === 0) return null;
    const known = times.filter((time) => time !== null);
    const oldest = known.length === times.length ? Math.min(...known) : null;
    return checkedText(oldest, this.today());
  });

  private readonly firstDay = computed(() => shiftMonths(this.today(), -this.monthsBack()));
  private readonly endDay = computed(() => shiftMonths(this.today(), this.monthsAhead()));
  protected readonly until = computed(() => longDay(this.endDay()));

  protected readonly months = computed(() => {
    const [from, to] = [midnight(this.firstDay()), midnight(this.endDay())];
    const today = this.today();
    const entries = this.calendars().flatMap(({ file, calendar, color, isShown, subscription }) =>
      calendar && isShown
        ? calendar.occurrences(from, to).map((occurrence): AgendaEntry => ({
            id: `${file.path}|${occurrence.key}`,
            calendar: file,
            isReadOnly: subscription !== null,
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
    effect(() => {
      const input = this.linkInput()?.nativeElement;
      if (!this.linkForm() || !input) return;
      input.value = '';
      input.focus();
    });
    effect((onCleanup) => {
      const stop = this.session.vault()?.on(({ type, entry }) => {
        if (type === 'modify' && isCalendarFile(entry)) this.contentVersion.update((n) => n + 1);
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
    const document = this.session.workbench()?.document;
    if (!document) return;
    const hidden = new Set(this.hidden());
    if (!hidden.delete(file.path)) hidden.add(file.path);
    // Pfade, die es nicht mehr gibt, sammeln sich sonst an.
    const known = this.calendars().map(({ file: { path } }) => path);
    this.subscriptions
      .updateOptions({ hidden: known.filter((path) => hidden.has(path)) })
      .catch((error: unknown) => showError(document, 'Die Auswahl ließ sich nicht merken', error));
  }

  protected createEvent(): void {
    this.linkForm.set(null);
    this.editing.set({ entry: null, place: null, heading: 'Neuer Termin', draft: newDraft() });
  }

  /** Fragt bei Serien, ob nur dieser Tag oder alle gemeint sind. */
  protected editEvent(entry: AgendaEntry, event: MouseEvent): void {
    this.choosePlace(entry, event, (place, isSeries) =>
      this.openEvent(entry.id, place, isSeries ? 'Serie ändern' : 'Termin ändern'),
    );
  }

  protected deleteEvent(entry: AgendaEntry, event: MouseEvent): void {
    const title = entry.occurrence.title || 'Ohne Titel';
    this.choosePlace(entry, event, (place) => this.actions.delete(place, title));
  }

  protected closeEvent(): void {
    this.editing.set(null);
  }

  protected async saveEvent({ place }: EventEditing, draft: EventDraft): Promise<void> {
    const file = await this.actions.save(place, draft);
    if (!file) return;
    this.editing.set(null);
    this.openEntry.set(null);
    this.reveal(file, draft.startDay);
  }

  protected toggleEntry(id: string): void {
    this.editing.set(null);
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
    const subscription = this.subscriptions.all().find(({ path }) => path === file.path);
    if (subscription) {
      const { id } = subscription;
      menu.addItem({
        title: 'Jetzt aktualisieren',
        icon: 'refresh-cw',
        onClick: () => this.subscriptions.refresh(id),
      });
      menu.addItem({
        title: 'Link ändern …',
        icon: 'link',
        onClick: () => this.askForLink(file, id),
      });
      menu.addItem({
        title: 'Abo beenden',
        icon: 'calendar-x',
        onClick: () => this.subscriptions.end(id),
      });
      menu.addSeparator();
    }
    workbench.fileMenus.contribute(menu, { entry: file, source: 'file-explorer-context-menu' });
    menu.showAtMouseEvent(event);
  }

  private choosePlace(
    { calendar: file, occurrence }: AgendaEntry,
    event: MouseEvent,
    run: (place: EventPlace, isSeries: boolean) => unknown,
  ): void {
    const { uid, recurrence, recurring } = occurrence;
    const icons = this.session.workbench()?.icons;
    if (!recurring || recurrence === null) {
      run({ file, uid, recurrence }, recurring);
      return;
    }
    const menu = new Menu(icons);
    menu.addItem({
      title: 'Nur diesen Termin',
      icon: 'calendar-days',
      onClick: () => run({ file, uid, recurrence }, false),
    });
    menu.addItem({
      title: 'Ganze Serie',
      icon: 'calendar-range',
      onClick: () => run({ file, uid, recurrence: null }, true),
    });
    menu.showAtMouseEvent(event);
  }

  private async openEvent(entry: string, place: EventPlace, heading: string): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const document = this.session.workbench()?.document;
    if (!vault || !workspace || !document) return;
    try {
      const draft = readEvent(await readCurrent(vault, workspace, place.file), place);
      this.linkForm.set(null);
      this.editing.set({ entry, place, heading, draft });
    } catch (error) {
      showError(document, 'Der Termin ließ sich nicht öffnen', error);
    }
  }

  /** Zeigt einen gespeicherten Termin, auch wenn sein Kalender oder sein Monat ausgeblendet war. */
  private reveal(file: VaultFile, day: string): void {
    if (this.hidden().has(file.path)) this.toggleCalendar(file);
    while (this.endDay() <= day) this.showLater();
    while (this.firstDay() > day) this.showEarlier();
  }

  protected refresh(): void {
    void this.subscriptions.refreshAll();
  }

  /** Öffnet das Feld für einen Link; ohne Datei für ein neues Abo. */
  protected askForLink(file?: VaultFile, id: string | null = null): void {
    this.linkProblem.set('');
    this.editing.set(null);
    this.linkForm.set({
      id,
      label: file ? `Neuer Link für „${file.basename}“` : 'Link des Kalenders',
    });
  }

  protected closeLinkForm(): void {
    this.linkForm.set(null);
  }

  protected async subscribe(event: Event, link: string): Promise<void> {
    event.preventDefault();
    const form = this.linkForm();
    if (!form || this.isSubscribing()) return;
    this.isSubscribing.set(true);
    this.linkProblem.set('');
    try {
      await this.subscriptions.subscribe(link, form.id ?? undefined);
      if (this.linkForm() === form) this.linkForm.set(null);
    } catch (error) {
      this.linkProblem.set(describeError(error));
    } finally {
      this.isSubscribing.set(false);
    }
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
