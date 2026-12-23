import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import { entryLabel, Keymap, templatesSettingsFromJson } from '@mycel/api-v2';
import { isConflictCopy, VaultFolder, type VaultFile } from '@mycel/core';
import type { LessonPlan, MaterialFile } from '@mycel/core/lessons';
import { currentProfile, formatTime, t } from '@mycel/i18n';
import { shortPlace, timeText, whenAndWhere } from '../calendar/date-text';
import { SubjectCalendar, type FreeEvent } from '../calendar/subject-calendar';
import { fileIcon, localDay, longDay, shortDay } from '../folder-page/folder-content';
import { FolderPageActions } from '../folder-page/folder-page-actions';
import type { OpenTask } from '../folder-page/open-tasks';
import { PeopleFilterSelect } from '../folder-page/people-filter';
import { projectsIn } from '../folder-page/project-tasks';
import { textParts } from '../folder-page/task-people';
import { TaskList } from '../folder-page/task-list';
import { Icon } from '../icons/icon';
import { collectPlaces, lessonNotesStamp } from '../inbox/filing-places';
import { findInboxFolder } from '../inbox/inbox-folder';
import { LinkNavigation } from '../links/link-navigation';
import { MascotImage } from '../mascot/mascot-image';
import { VaultSession } from '../session/vault-session';
import { isStudyUnit, StudyToday } from '../study/study-today';
import { TEMPLATES_ID } from '../templates/templates-plugin';
import { TodayActions } from './today-actions';
import {
  byLastChange,
  dayHeading,
  daysUntil,
  lastLines,
  lessonDay,
  nextExams,
  nextLessons,
  plannedModules,
  withoutDay,
  type NextLesson,
  type PlannedModule,
} from './today-content';

const MAX_RECENT = 6;
const MAX_NOTE_LINES = 5;
const MINUTE_MS = 60_000;
/** Mehrere Änderungen kurz nacheinander, etwa beim Kopieren eines Ordners, zählen einmal. */
const SETTLE_MS = 60;

interface LessonCard {
  readonly key: string;
  readonly next: NextLesson;
  /** „Heute, 18:00–21:15, A/1.02, Termin 5“. */
  readonly when: string;
  /** Der Ort, wie er im Kalender steht. */
  readonly location: string;
  readonly isToday: boolean;
  readonly notes: MaterialFile | null;
  readonly script: MaterialFile | null;
}

interface RecentRow {
  readonly file: VaultFile;
  readonly label: string;
  readonly icon: string;
  readonly where: string;
  readonly modified: string;
}

/**
 * Inhalt der Startansicht: was heute ansteht und woran man zuletzt gearbeitet hat. Alles kommt aus
 * den Dateien des Vaults; Vorlesungen und Klausuren nur, wo ein Ordner Termine hat.
 */
@Component({
  selector: 'my-today-pane',
  imports: [Icon, MascotImage, NgTemplateOutlet, PeopleFilterSelect, StudyToday],
  providers: [TaskList],
  templateUrl: './today-pane.html',
  styleUrl: './today-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-today' },
})
export class TodayPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly actions = inject(TodayActions);
  private readonly folderActions = inject(FolderPageActions);
  private readonly calendar = inject(SubjectCalendar);

  protected readonly tasks = inject(TaskList);

  /** Lernplan und Karteikarten gehören nur zum Profil „Studium“. */
  protected readonly showsStudy = currentProfile() === 'study';
  /** Bei der Arbeit stehen Aufgaben je Projekt da, mit Zuständigen, dazu alle Termine des Tages. */
  protected readonly isWork = currentProfile() === 'work';
  protected readonly today = signal(localDay());
  private readonly visibilityVersion = signal(0);
  /** Fächer mit Terminen; `null`, bis sie zum ersten Mal ausgewertet sind. */
  private readonly modules = signal<readonly PlannedModule[] | null>(null);
  private readonly freeEvents = signal<readonly FreeEvent[]>([]);
  protected readonly noteLines = signal<readonly string[]>([]);
  protected readonly hasThought = signal(false);

  protected readonly heading = computed(() => dayHeading(this.today()));
  protected readonly isReady = computed(() => this.modules() !== null);

  private readonly files = computed(() => {
    this.session.treeVersion();
    this.visibilityVersion();
    const isShown = this.session.workbench()?.fileVisibility.filter() ?? (() => true);
    return (this.session.vault()?.files() ?? []).filter(
      (file) => isShown(file) && !isConflictCopy(file),
    );
  });

  protected readonly dailyNote = computed(() => {
    this.session.treeVersion();
    this.today();
    return this.actions.dailyNote();
  });

  protected readonly lessons = computed<readonly LessonCard[]>(() => {
    const today = this.today();
    return nextLessons(this.modules() ?? [], today).map((next) => {
      const { module, day, time, lesson } = next;
      const number = lesson ? t('lessons.session', { number: lesson.number }) : '';
      return {
        key: `${module.path}|${number}|${time?.start ?? ''}`,
        next,
        when: [lessonDay(day, today), whenAndWhere(time), number].filter(Boolean).join(', '),
        location: time?.location ?? '',
        isToday: day === today,
        notes: lesson?.files.notes[0] ?? null,
        script: lesson?.files.script[0] ?? null,
      };
    });
  });

  protected readonly exams = computed(() => {
    const today = this.today();
    return nextExams(this.modules() ?? [], today).map(({ module, date, time, isSubmission }) => ({
      key: `${module.path}|${isSubmission}|${date}`,
      module,
      date: longDay(date),
      days: daysUntil(date, today),
      isSubmission,
      location: time?.location ?? '',
      details: [
        isSubmission ? t('today.submission') : '',
        whenAndWhere(time),
        isSubmission ? '' : gapsText(module.plan),
      ]
        .filter(Boolean)
        .join(', '),
    }));
  });
  protected readonly examHeading = computed(() =>
    this.exams().some(({ isSubmission }) => isSubmission)
      ? t('today.examsAndSubmissions')
      : t('today.exams'),
  );

  /** Termine von heute ohne Projekt, etwa eine Teamrunde. */
  protected readonly events = computed(() =>
    this.freeEvents().map(({ title, date }) => ({
      key: `${title}|${date.start}`,
      title,
      location: date.location,
      details: shortPlace(date.location),
      time: date.allDay ? t('calendar.allDay') : timeText(date),
    })),
  );
  protected readonly eventHeading = computed(() =>
    this.lessons().some(({ isToday }) => isToday) ? t('today.moreEvents') : t('today.events'),
  );

  protected readonly projectTasks = computed(() => {
    const today = this.today();
    return this.tasks.projects().map(({ project, tasks }) => ({
      project,
      tasks: tasks.map((task) => ({
        task,
        parts: textParts(withoutDay(task.text), task.people),
        due: task.due === null ? '' : dueText(task.due, today),
        isOverdue: task.due !== null && task.due < today,
      })),
    }));
  });

  /** Es gibt Fächer, aber keinen Termin, der noch kommt: Dann fehlen die Daten wahrscheinlich. */
  protected readonly lacksDates = computed(
    () => !!this.modules()?.length && this.lessons().length === 0 && this.exams().length === 0,
  );

  protected readonly recent = computed<readonly RecentRow[]>(() => {
    // Eine gespeicherte Notiz ändert nur ihr Datum, nicht den Dateibaum.
    this.session.metadataVersion();
    const today = this.today();
    const daily = this.dailyNote();
    // Bilder gehören fast immer zu einer Notiz, an der man gearbeitet hat; die steht schon da.
    const files = this.files().filter(
      (file) => file !== daily && fileIcon(file.extension.toLowerCase()) !== 'image',
    );
    return byLastChange(files)
      .slice(0, MAX_RECENT)
      .map((file) => ({
        file,
        label: file.extension === 'md' ? entryLabel(file) : file.basename,
        icon: fileIcon(file.extension.toLowerCase()),
        where:
          file.parent && file.parent.path !== '/' ? file.parent.path.replaceAll('/', ' / ') : '',
        modified: lastChange(file, today),
      }));
  });

  protected readonly moreTasks = computed(() => {
    const more = this.tasks.more();
    return more > 0 ? t('openTasks.showMore', { count: more }) : '';
  });

  private readonly lessonNotes = computed(() => {
    this.session.treeVersion();
    this.session.metadataVersion();
    const vault = this.session.vault();
    return vault ? lessonNotesStamp(vault) : '';
  });

  constructor() {
    // Um Mitternacht beginnt auf der offenen Seite ein neuer Tag.
    const timer = setInterval(() => this.today.set(localDay()), MINUTE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect((onCleanup) => {
      const visibility = this.session.workbench()?.fileVisibility;
      const stop = visibility?.onChange(() => this.visibilityVersion.update((count) => count + 1));
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      this.session.treeVersion();
      this.lessonNotes();
      this.calendar.version();
      const today = this.today();
      let current = true;
      const wait = setTimeout(
        () => void this.loadModules(today, () => current),
        untracked(this.modules) ? SETTLE_MS : 0,
      );
      onCleanup(() => {
        current = false;
        clearTimeout(wait);
      });
    });
    effect((onCleanup) => {
      let current = true;
      onCleanup(() => (current = false));
      void this.loadTasks(() => current);
    });
    effect((onCleanup) => {
      let current = true;
      onCleanup(() => (current = false));
      void this.loadDailyNote(() => current);
    });
  }

  protected openFile(file: Pick<VaultFile, 'path'>, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(file.path, event);
  }

  protected openFolder(path: string, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const opened = this.session.workspace()?.showFolder(path, Keymap.isModEvent(event));
    void opened?.catch((error: unknown) => this.session.error.set(String(error)));
  }

  protected openCalendar(event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const opened = this.session.workspace()?.showCalendar(Keymap.isModEvent(event));
    void opened?.catch((error: unknown) => this.session.error.set(String(error)));
  }

  protected beginNotes({ module, lesson }: NextLesson, event: MouseEvent): void {
    const folder = this.session.vault()?.getEntry(module.path);
    if (lesson && folder instanceof VaultFolder) {
      void this.folderActions.createNote(folder, module.plan, lesson, 'notes', event);
    }
  }

  protected openTask(task: OpenTask, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.navigation.revealRange(task.file.path, task.from, task.to, event, { follow: true });
  }

  protected async completeTask(task: OpenTask, box: HTMLInputElement): Promise<void> {
    // Die Aufgabe verschwindet erst, wenn die Notiz geschrieben ist.
    if (!(await this.actions.completeTask(task))) box.checked = false;
  }

  protected openDailyNote(event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.actions.openDailyNote(event);
  }

  protected async keepThought(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const thought = field.value.trim();
    // Misslingt es, bleibt der Text stehen.
    if (thought === '' || !(await this.actions.keepThought(thought))) return;
    field.value = '';
    this.hasThought.set(false);
  }

  private async loadModules(today: string, isCurrent: () => boolean): Promise<void> {
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    if (!vault || !metadataCache) return;
    const inbox = findInboxFolder(vault);
    const calendar = await this.calendar.dates();
    const places = await collectPlaces({ vault, metadataCache, inbox, today, calendar });
    const events = this.isWork ? await this.calendar.freeEventsOn(today) : [];
    if (!isCurrent()) return;
    this.modules.set(plannedModules(places.modules));
    this.freeEvents.set(events);
    if (this.isWork) this.tasks.setProjects(projectsIn(places.modules, places.folders));
  }

  /** Aufgaben aus allen Notizen, die zuletzt geänderten zuerst; Vorlagen enthalten keine echten. */
  private async loadTasks(isCurrent: () => boolean): Promise<void> {
    const files = this.files();
    const config = this.session.workbench()?.config;
    if (!config) return;
    const { folder } = templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));
    const notes = files.filter(({ path }) => folder === '' || !path.startsWith(`${folder}/`));
    const tasks = await this.tasks.read(byLastChange(notes), isCurrent);
    if (tasks) this.tasks.set(this.showsStudy ? tasks.filter((task) => !isStudyUnit(task)) : tasks);
  }

  private async loadDailyNote(isCurrent: () => boolean): Promise<void> {
    this.session.metadataVersion();
    const note = this.dailyNote();
    const vault = this.session.vault();
    const text = note && vault ? await vault.cachedRead(note).catch(() => '') : '';
    if (isCurrent()) this.noteLines.set(lastLines(text, MAX_NOTE_LINES));
  }
}

/** „War am 20. Dez. fällig“, „Heute“, „Morgen“, „Fr., 25. Dez.“. */
function dueText(due: string, today: string): string {
  return due < today
    ? t('openTasks.wasDue', { date: shortDay(due, today) })
    : lessonDay(due, today);
}

function gapsText({ expected, missing }: LessonPlan): string {
  if (expected === 0) return '';
  return missing === 0
    ? t('today.materialsComplete')
    : t('today.materialsMissing', { count: missing });
}

/** „14:05 Uhr“ für heute, sonst der Tag. */
function lastChange(file: VaultFile, today: string): string {
  const changed = new Date(file.stat.mtime);
  const day = localDay(changed);
  if (day !== today) return shortDay(day, today);
  return t('today.changedAt', { time: formatTime(changed) });
}
