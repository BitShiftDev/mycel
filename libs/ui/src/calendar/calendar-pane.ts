import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { deviceKind, Keymap, Menu, readCurrent } from '@mycel/api-v2';
import { describeError, VaultFolder, type VaultFile } from '@mycel/core';
import { parseCalendar, readEvent, type Calendar, type EventDraft } from '@mycel/core/calendar';
import { newVaultWords, t, type TextKey } from '@mycel/i18n';
import { ActiveDesign } from '../appearance/active-design';
import { lessonNotePath, localDay, longDay } from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { carriesFiles, droppedFiles } from '../inbox/dropped-files';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { CalendarActions } from './calendar-actions';
import {
  agendaMonths,
  calendarColors,
  checkedText,
  dayTitle,
  leadText,
  monthName,
  subjectText,
  titleText,
  type AgendaEntry,
} from './calendar-content';
import {
  calendarFiles,
  findCalendarFolder,
  isCalendarFile,
  type EventPlace,
} from './calendar-files';
import {
  addDays,
  midnight,
  minuteOf,
  monthWeeks,
  shiftMonths,
  weekDays,
  weekName,
  weekNumber,
} from './calendar-grid';
import type { EntryClick } from './calendar-chip';
import { CalendarMonth, type DayClick, type NoteClick } from './calendar-month';
import { CalendarNotes, mergeEntries } from './calendar-notes';
import { CalendarSubscriptions } from './calendar-subscriptions';
import { CalendarWeek } from './calendar-week';
import { draftOn, newDraft } from './event-draft';
import { EventDetails, type NoteLink } from './event-details';
import { EventForm } from './event-form';
import { SubjectCalendar } from './subject-calendar';
import { SubjectForm } from './subject-form';

/** So viele Monate zeigt die Liste zuerst und je Klick auf „Weitere Termine“ zusätzlich. */
const MONTHS_AHEAD = 3;
const MINUTE_MS = 60_000;

const VIEWS = [
  { id: 'list', label: t('calendar.list') },
  { id: 'week', label: t('calendar.week') },
  { id: 'month', label: t('calendar.month') },
] as const;
type CalendarMode = (typeof VIEWS)[number]['id'];

/** Was aus den Notizen kommt und sich wie ein Kalender ausblenden lässt. */
const NOTE_SOURCES = [
  { id: 'lesson', label: 'calendar.lectures' },
  { id: 'exam', label: 'calendar.exams' },
  { id: 'daily', label: 'calendar.dailyNotes' },
] as const satisfies readonly { readonly id: string; readonly label: TextKey }[];
type NoteSource = (typeof NOTE_SOURCES)[number]['id'];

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

/**
 * Inhalt des Kalenders: die Kalender zum Ein- und Ausblenden und ihre Termine als Liste, Woche oder
 * Monat, dazu Vorlesungen, Klausuren und tägliche Notizen aus dem Vault.
 */
@Component({
  selector: 'my-calendar-pane',
  imports: [CalendarMonth, CalendarWeek, EventDetails, EventForm, Icon, SubjectForm],
  providers: [CalendarNotes],
  templateUrl: './calendar-pane.html',
  styleUrls: ['./calendar-pane.css', './calendar-views.css'],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar' },
})
export class CalendarPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly actions = inject(CalendarActions);
  private readonly subscriptions = inject(CalendarSubscriptions);
  private readonly navigation = inject(LinkNavigation);
  private readonly notes = inject(CalendarNotes);
  private readonly subjects = inject(SubjectCalendar);
  protected readonly design = inject(ActiveDesign);

  protected readonly isBusy = this.actions.busy;
  protected readonly isChecking = this.subscriptions.isChecking;
  protected readonly linkForm = signal<LinkForm | null>(null);
  protected readonly linkProblem = signal('');
  protected readonly isSubscribing = signal(false);
  protected readonly editing = signal<EventEditing | null>(null);
  private readonly linkInput = viewChild<ElementRef<HTMLInputElement>>('linkInput');
  private readonly eventForm = viewChild(EventForm);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  protected readonly isOver = signal(false);
  /** Termin, dessen Einzelheiten offen sind. */
  protected readonly openEntry = signal<string | null>(null);
  protected readonly today = signal(localDay());
  /** Die Uhrzeit in Minuten seit Mitternacht. */
  protected readonly minute = signal(minuteOf(new Date()));
  protected readonly views = VIEWS;
  /** In die schmalen Tage passt kein Termin: Ein Tipp führt in die Woche statt zu einem neuen. */
  protected readonly isPhone = deviceKind() === 'phone';
  protected readonly view = linkedSignal<CalendarMode>(() => {
    const stored = this.subscriptions.options()['view'];
    return VIEWS.find(({ id }) => id === stored)?.id ?? 'list';
  });
  /** Der Tag, dessen Woche oder Monat zu sehen ist; `null` folgt dem heutigen. */
  private readonly chosenDay = signal<string | null>(null);
  protected readonly shownDay = computed(() => this.chosenDay() ?? this.today());
  private readonly monthsAhead = signal(MONTHS_AHEAD);
  private readonly monthsBack = signal(0);
  /** Zählt Änderungen am Inhalt von Kalenderdateien; der Dateibaum meldet nur neue und gelöschte. */
  private readonly contentVersion = signal(0);
  /** `null`, bis die Dateien zum ersten Mal gelesen sind. */
  private readonly loaded = signal<readonly LoadedCalendar[] | null>(null);
  /** Dasselbe ohne Signal, damit das Lesen sich nicht selbst anstößt. */
  private lastLoaded: readonly LoadedCalendar[] = [];

  /** Ob es etwas zu zeigen gibt; `null`, solange das noch offen ist. */
  protected readonly hasDates = computed(() => {
    if (this.calendars().length > 0 || this.notes.entries().length > 0) return true;
    return this.loaded() !== null && this.notes.isReady() ? false : null;
  });
  protected readonly folderName = computed(() => {
    this.session.treeVersion();
    const vault = this.session.vault();
    return (vault && findCalendarFolder(vault)?.name) ?? newVaultWords().calendarFolder;
  });

  private readonly hidden = computed<ReadonlySet<string>>(() => {
    return textSet(this.subscriptions.options()['hidden']);
  });
  private readonly hiddenNotes = computed<ReadonlySet<string>>(() => {
    return textSet(this.subscriptions.options()['hiddenNotes']);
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

  /** Die Tage in Woche und Monat; leer in der Liste, die nur Tage mit Terminen hat. */
  private readonly gridDays = computed<readonly string[]>(() => {
    if (this.view() === 'list') return [];
    return this.view() === 'week' ? weekDays(this.shownDay()) : monthWeeks(this.shownDay()).flat();
  });

  protected readonly entries = computed<readonly AgendaEntry[]>(() => {
    const days = this.gridDays();
    const first = days[0] ?? this.firstDay();
    const last = days.at(-1) ?? addDays(this.endDay(), -1);
    const [from, to] = [midnight(first), midnight(addDays(last, 1))];
    const hiddenNotes = this.hiddenNotes();
    const fromNotes = this.notes
      .entries()
      .filter(({ occurrence: { startDay } }) => startDay >= first && startDay <= last);
    const fromCalendars = this.calendars().flatMap(
      ({ file, calendar, color, isShown, subscription }) =>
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
    return mergeEntries(fromNotes, fromCalendars, (entry) =>
      this.subjects.placeOf(subjectText(entry)),
    ).filter(({ note }) => !note || !hiddenNotes.has(note.kind));
  });

  private readonly agenda = computed(() =>
    this.view() === 'list' ? agendaMonths(this.entries(), this.firstDay()) : [],
  );
  protected readonly months = computed(() => {
    const today = this.today();
    const notes = this.dailyNotes();
    return this.agenda().map(({ title, days }) => ({
      title,
      days: days.map(({ day, entries }) => ({
        day,
        ...dayTitle(day, today),
        note: notes.get(day) ?? null,
        entries: entries.map((entry) => ({ ...entry, time: leadText(entry, day) })),
      })),
    }));
  });

  /** Tägliche Notizen der gezeigten Tage, auch wenn sie ausgeblendet sind. */
  private readonly foundNotes = computed(() => {
    const listed = this.agenda().flatMap(({ days }) => days.map(({ day }) => day));
    return this.notes.dailyNotes(this.view() === 'list' ? listed : this.gridDays());
  });
  protected readonly dailyNotes = computed<ReadonlyMap<string, VaultFile>>(() =>
    this.hiddenNotes().has('daily') ? new Map() : this.foundNotes(),
  );

  /** Nur was es gibt, lässt sich ausblenden. */
  protected readonly noteSources = computed(() => {
    const kinds = new Set<NoteSource>(this.notes.entries().map(({ note }) => note!.kind));
    if (this.foundNotes().size > 0) kinds.add('daily');
    return NOTE_SOURCES.filter(({ id }) => kinds.has(id)).map((source) => ({
      ...source,
      label: t(source.label),
      color: source.id === 'daily' ? '' : `var(--mycel-calendar-${source.id})`,
      isShown: !this.hiddenNotes().has(source.id),
    }));
  });

  protected readonly periodName = computed(() =>
    this.view() === 'week' ? weekName(this.shownDay()) : monthName(this.shownDay()),
  );
  protected readonly periodHint = computed(() =>
    this.view() === 'week' ? t('calendar.weekNumber', { number: weekNumber(this.shownDay()) }) : '',
  );

  /** Der Termin, dessen Einzelheiten in Woche und Monat neben ihm stehen. */
  protected readonly cardEntry = computed(() => {
    const id = this.view() === 'list' ? null : this.openEntry();
    return this.entries().find((entry) => entry.id === id) ?? null;
  });

  protected readonly title = titleText;

  constructor() {
    // Um Mitternacht beginnt auf der offenen Seite ein neuer Tag.
    const timer = setInterval(() => {
      this.today.set(localDay());
      this.minute.set(minuteOf(new Date()));
    }, MINUTE_MS);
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
    const hidden = new Set(this.hidden());
    if (!hidden.delete(file.path)) hidden.add(file.path);
    // Pfade, die es nicht mehr gibt, sammeln sich sonst an.
    const known = this.calendars().map(({ file: { path } }) => path);
    this.keep({ hidden: known.filter((path) => hidden.has(path)) });
  }

  protected toggleNotes(source: NoteSource): void {
    const hidden = new Set(this.hiddenNotes());
    if (!hidden.delete(source)) hidden.add(source);
    this.keep({ hiddenNotes: NOTE_SOURCES.map(({ id }) => id).filter((id) => hidden.has(id)) });
  }

  protected showView(view: CalendarMode): void {
    this.openEntry.set(null);
    this.view.set(view);
    this.keep({ view });
  }

  protected showWeek(day: string): void {
    this.chosenDay.set(day);
    this.showView('week');
  }

  /** Blättert um eine Woche oder einen Monat. */
  protected turn(direction: 1 | -1): void {
    this.openEntry.set(null);
    const day = this.shownDay();
    this.chosenDay.set(
      this.view() === 'week' ? addDays(day, 7 * direction) : shiftMonths(day, direction),
    );
  }

  protected showToday(): void {
    this.openEntry.set(null);
    this.chosenDay.set(null);
  }

  protected createEvent(draft = newDraft()): void {
    this.linkForm.set(null);
    this.editing.set({ entry: null, place: null, heading: t('calendar.newEvent'), draft });
  }

  /** Legt am angeklickten Tag einen Termin an; ist schon ein Formular offen, rückt es dorthin. */
  protected pickDay({ day, minute }: DayClick): void {
    const draft = draftOn(day, minute);
    const form = this.eventForm();
    if (form) form.moveTo(day, minute === null ? null : draft.startTime);
    else this.createEvent(draft);
  }

  /** Zeigt die Einzelheiten eines Termins neben ihm. */
  protected showCard({ entry, source }: EntryClick): void {
    this.openEntry.set(entry.id);
    // Den Platz neben dem Knopf sucht das CSS über den Anker, den `source` setzt.
    this.card()?.nativeElement.showPopover?.({ source });
  }

  protected closeCard(): void {
    this.card()?.nativeElement.hidePopover?.();
    if (this.view() !== 'list') this.openEntry.set(null);
  }

  /** Ein Klick daneben oder Escape schließt die Karte; dabei kann schon die nächste offen sein. */
  protected cardToggled(card: HTMLElement, event: ToggleEvent): void {
    if (event.newState === 'closed' && !card.matches(':popover-open')) this.closeCard();
  }

  protected openNote({ file, event }: NoteClick): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(file.path, event);
  }

  protected openLink({ path, isFolder }: NoteLink, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    if (!isFolder) {
      this.navigation.followFile(path, event);
      return;
    }
    const opened = this.session.workspace()?.showFolder(path, Keymap.isModEvent(event));
    void opened?.catch((error: unknown) => this.session.error.set(describeError(error)));
  }

  /** Ob sich dem Termin ein Fach zuordnen lässt; was das bewirkt, zeigt nur die neue Oberfläche. */
  protected canAssign(entry: AgendaEntry): boolean {
    const usesNewDesign = this.session.workbench()?.appearance.usesNewDesign ?? false;
    return entry.calendar !== null && usesNewDesign && this.subjects.hasSubject(subjectText(entry));
  }

  protected askSubject(entry: AgendaEntry): void {
    this.subjects.ask(subjectText(entry));
  }

  /** Öffnet alle Zuordnungen und Regeln, mit `calendar` nur für dessen Termine. */
  protected askSubjects(calendar: string | null = null): void {
    this.subjects.asked.set({ scope: 'all', calendar });
  }

  /** Wohin ein Termin eines Fachs führt: zur Mitschrift und zum Fach. */
  protected linksOf({ note, subject }: AgendaEntry): NoteLink[] {
    const place = note ?? subject;
    if (!place) return [];
    const links: NoteLink[] = [];
    if (place.lessonNotes) {
      links.push({ label: t('calendar.openNotes'), path: place.lessonNotes, isFolder: false });
    }
    // Seiten von Ordnern gibt es nur in der neuen Oberfläche.
    if (this.session.workbench()?.appearance.usesNewDesign) {
      links.push({ label: t('calendar.openCourse'), path: place.folder, isFolder: true });
      return links;
    }
    const vault = this.session.vault();
    const folder = place.folder === '/' ? vault?.root : vault?.getEntry(place.folder);
    const dates = folder instanceof VaultFolder ? vault?.getFile(lessonNotePath(folder)) : null;
    if (dates) links.push({ label: t('calendar.openSessions'), path: dates.path, isFolder: false });
    return links;
  }

  private keep(options: Record<string, unknown>): void {
    const document = this.session.workbench()?.document;
    if (!document) return;
    this.subscriptions
      .updateOptions(options)
      .catch((error: unknown) => showError(document, t('calendar.selectionFailed'), error));
  }

  /** Fragt bei Serien, ob nur dieser Tag oder alle gemeint sind. */
  protected editEvent(entry: AgendaEntry, event: MouseEvent): void {
    this.choosePlace(entry, event, (place, isSeries) =>
      this.openEvent(entry.id, place, t(isSeries ? 'calendar.editSeries' : 'calendar.editEvent')),
    );
  }

  protected deleteEvent(entry: AgendaEntry, event: MouseEvent): void {
    const title = titleText(entry);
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

  /** Auf dem Handy ist neben „Neuer Termin“ nur Platz für ein Menü. */
  protected showActions(event: MouseEvent, fileInput: HTMLInputElement): void {
    const menu = new Menu(this.session.workbench()?.icons);
    menu.addItem({
      title: t('calendar.subscribeTo'),
      icon: 'link',
      onClick: () => this.askForLink(),
    });
    menu.addItem({
      title: t(this.isBusy() ? 'calendar.busy' : 'calendar.import'),
      icon: 'import',
      disabled: this.isBusy(),
      onClick: () => fileInput.click(),
    });
    menu.showAtMouseEvent(event);
  }

  protected showMenu(file: VaultFile, event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const menu = new Menu(workbench.icons);
    const subscription = this.subscriptions.all().find(({ path }) => path === file.path);
    if (subscription) {
      const { id } = subscription;
      menu.addItem({
        title: t('calendar.refresh'),
        icon: 'refresh-cw',
        onClick: () => this.subscriptions.refresh(id),
      });
      menu.addItem({
        title: t('calendar.changeLink'),
        icon: 'link',
        onClick: () => this.askForLink(file, id),
      });
      menu.addItem({
        title: t('calendar.endSubscription'),
        icon: 'calendar-x',
        onClick: () => this.subscriptions.end(id),
      });
      menu.addSeparator();
    }
    if (this.design.isNew()) {
      menu.addItem({
        title: t('calendar.assignCoursesMenu'),
        icon: 'folder-open',
        onClick: () => this.askSubjects(file.path),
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
    if (!file) return;
    // Karte und Menü lägen sonst übereinander.
    this.closeCard();
    const { uid, recurrence, recurring } = occurrence;
    const icons = this.session.workbench()?.icons;
    if (!recurring || recurrence === null) {
      run({ file, uid, recurrence }, recurring);
      return;
    }
    const menu = new Menu(icons);
    menu.addItem({
      title: t('calendar.onlyThis'),
      icon: 'calendar-days',
      onClick: () => run({ file, uid, recurrence }, false),
    });
    menu.addItem({
      title: t('calendar.wholeSeries'),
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
      showError(document, t('calendar.openFailed'), error);
    }
  }

  /** Zeigt einen gespeicherten Termin, auch wenn sein Kalender oder sein Monat ausgeblendet war. */
  private reveal(file: VaultFile, day: string): void {
    if (this.hidden().has(file.path)) this.toggleCalendar(file);
    while (this.endDay() <= day) this.showLater();
    while (this.firstDay() > day) this.showEarlier();
    this.chosenDay.set(day);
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
      label: file ? t('calendar.newLinkFor', { name: file.basename }) : t('calendar.link'),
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
      const added = await this.subscriptions.subscribe(link, form.id ?? undefined);
      if (added) this.subjects.askAboutNew([added.path]);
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

function textSet(value: unknown): ReadonlySet<string> {
  return new Set(Array.isArray(value) ? value.filter((each) => typeof each === 'string') : []);
}
