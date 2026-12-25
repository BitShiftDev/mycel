import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { entryLabel, Keymap, Menu, sortedChildren } from '@mycel/api-v2';
import { isConflictCopy, VaultFile, VaultFolder } from '@mycel/core';
import {
  isMaterialFolder,
  type CalendarDate,
  type CalendarDates,
  type Lesson,
  type LessonAssignment,
  type LessonPlan,
  type MaterialFile,
  type MaterialKind,
  visibleKinds,
} from '@mycel/core/lessons';
import { t } from '@mycel/i18n';
import { whenAndWhere } from '../calendar/date-text';
import { SubjectCalendar } from '../calendar/subject-calendar';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import {
  daysBetween,
  fileIcon,
  filesUnder,
  fileType,
  folderPlan,
  foldersBetween,
  kindName,
  lessonNotePath,
  lessonNoteTitle,
  localDay,
  longDay,
  shortDay,
} from './folder-content';
import { FolderPageActions } from './folder-page-actions';
import type { OpenTask } from './open-tasks';
import { PeopleFilterSelect } from './people-filter';
import { TaskList } from './task-list';

/** Längere Listen zeigen den Rest erst auf Wunsch. */
const MAX_FILES = 200;
const MINUTE_MS = 60_000;

/** Eine Datei als Zeile. */
interface FileRow {
  readonly file: VaultFile;
  readonly label: string;
  readonly icon: string;
  readonly type: string;
  readonly where: string;
  readonly modified: string;
}

/** Eine Zelle: Dateien, ein Angebot zum Anlegen, eine Lücke oder nichts. */
interface Cell {
  readonly kind: MaterialKind;
  readonly name: string;
  readonly files: readonly MaterialFile[];
  readonly icon: string;
  readonly label: string;
  readonly offersNote: boolean;
  /** Fehlt, obwohl der Termin schon war und der Ordner diese Art sonst hat. */
  readonly isMissing: boolean;
}

interface LessonRow {
  readonly lesson: Lesson;
  /** „Di., 8. Dez., 18:00–21:15, A/1.02“. */
  readonly when: string;
  /** Der Ort, wie er im Kalender steht. */
  readonly location: string;
  readonly cells: readonly Cell[];
}

/** Eine Vorlesung aus dem Kalender, die nicht in der Tabelle steht. */
interface LooseRow {
  readonly key: string;
  readonly when: string;
  readonly location: string;
  readonly hint: string;
}

/** Ein Unterordner; mit Terminen zeigt er seinen Stand. */
interface FolderRow {
  readonly folder: VaultFolder;
  readonly count: string;
  readonly progress: { readonly text: string; readonly percent: number } | null;
  readonly exam: string;
}

/** Texte, die die Seite braucht, zusammen mit dem Ordner, für den sie gelten. */
interface LoadedNotes {
  readonly folder: VaultFolder;
  /** Text von `Termine.md` je Pfad, für den Ordner und seine Unterordner. */
  readonly texts: ReadonlyMap<string, string>;
}

/**
 * Inhalt der Ordnerseite: bei einem Ordner mit Terminen die Tabelle der Termine mit ihren
 * Unterlagen und Lücken, sonst Unterordner und Dateien als Liste; daneben die offenen Aufgaben
 * aus den Notizen des Ordners.
 */
@Component({
  selector: 'my-folder-page-pane',
  imports: [Icon, NgTemplateOutlet, PeopleFilterSelect],
  providers: [TaskList],
  templateUrl: './folder-page-pane.html',
  styleUrl: './folder-page-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-folder-page' },
})
export class FolderPagePane {
  protected readonly t = t;
  /** Pfad des Ordners; `/` ist der ganze Vault. */
  readonly path = input('/');

  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly actions = inject(FolderPageActions);
  private readonly calendar = inject(SubjectCalendar);

  protected readonly tasks = inject(TaskList);

  private readonly visibilityVersion = signal(0);
  private readonly today = signal(localDay());
  private readonly notes = signal<LoadedNotes | null>(null);
  /** Was der Kalender je Ordner sagt; `null`, bis er gelesen ist. */
  private readonly dates = signal<ReadonlyMap<string, CalendarDates> | null>(null);
  /** Wechselt das Profil, lädt der Vault neu, und die Seite entsteht neu. */
  private readonly kinds = visibleKinds();
  protected readonly kindNames = this.kinds.map(kindName);

  /** Bei jedem Ordner beginnt die Seite mit seinen Terminen und einer kurzen Liste. */
  protected readonly showsFiles = linkedSignal({ source: this.path, computation: () => false });
  protected readonly showsAllRows = linkedSignal({ source: this.path, computation: () => false });

  protected readonly folder = computed(
    () => {
      this.session.treeVersion();
      return this.session.vault()?.getFolder(this.path()) ?? null;
    },
    // Der Ordner bleibt dasselbe Objekt, wenn sich Name, Eltern oder Inhalt ändern.
    { equal: () => false },
  );

  private readonly isShown = computed(() => {
    this.visibilityVersion();
    const isVisible = this.session.workbench()?.fileVisibility.filter() ?? (() => true);
    return (file: VaultFile) => isVisible(file) && !isConflictCopy(file);
  });

  private readonly files = computed(() => {
    this.session.treeVersion();
    const folder = this.folder();
    return folder ? filesUnder(folder, this.isShown()) : [];
  });

  /** Erst mit den Texten steht fest, was der Ordner ist; vorher bleibt die Seite leer. */
  protected readonly isReady = computed(
    () => this.notes()?.folder === this.folder() && this.dates() !== null,
  );

  protected readonly plan = computed(() => {
    const folder = this.folder();
    return folder && this.isReady() ? this.planOf(folder, this.files()) : null;
  });

  protected readonly title = computed(() => {
    const folder = this.folder();
    return folder && folder.path !== '/' ? folder.name : (this.session.vault()?.name ?? '');
  });

  /** Name der Notiz mit den Terminen, für die Texte dazu. */
  protected readonly noteTitle = computed(() => {
    this.session.treeVersion();
    const folder = this.folder();
    return folder ? lessonNoteTitle(folder) : '';
  });

  /** Die Ordner darüber, der Vault zuerst. */
  protected readonly parents = computed(() => {
    const parents: { readonly path: string; readonly name: string }[] = [];
    for (let parent = this.folder()?.parent; parent; parent = parent.parent) {
      const isRoot = parent.path === '/';
      parents.unshift({
        path: parent.path,
        name: isRoot ? this.session.vault()?.name || 'Vault' : parent.name,
      });
    }
    return parents;
  });

  /** Wann die Klausur ist und was bis heute fehlt. */
  protected readonly summary = computed(() => {
    const plan = this.plan();
    if (!plan) return '';
    const today = this.today();
    return [examText(plan, today), ...submissionTexts(plan, today), missingText(plan)]
      .filter(Boolean)
      .join(' ');
  });

  /** Ob der Kalender Tage nennt, die noch nicht in „Termine“ stehen; Vergangenes lohnt nicht mehr. */
  protected readonly canAdopt = computed(() => {
    const today = this.today();
    const plan = this.plan();
    const calendar = plan?.calendar;
    if (!plan || !calendar) return false;
    const { rows, exam } = calendar.pending;
    const days = [
      ...calendar.loose.map(({ date }) => date.day),
      ...plan.lessons.flatMap(({ time }) => time?.day ?? []),
      calendar.exam?.day ?? '',
    ];
    return (rows.length > 0 || exam !== null) && days.some((day) => day >= today);
  });

  /** Kommende Vorlesungen ohne Nummer oder an einem anderen Tag als in „Termine“. */
  protected readonly looseRows = computed<readonly LooseRow[]>(() => {
    const today = this.today();
    return (this.plan()?.calendar?.loose ?? [])
      .filter(({ date }) => date.day >= today)
      .map(({ date, number }) => ({
        key: `${date.start}`,
        when: dayAndTime(date.day, date, today),
        location: date.location,
        hint: number === null ? '' : t('folderPage.otherDay', { number, note: this.noteTitle() }),
      }));
  });

  protected readonly fileCount = computed(() =>
    t('folderPage.files', { count: this.files().length }),
  );

  protected readonly lessonRows = computed<readonly LessonRow[]>(() => {
    const plan = this.plan();
    if (!plan) return [];
    const today = this.today();
    return plan.lessons.map((lesson) => ({
      lesson,
      when: lesson.date ? dayAndTime(lesson.date, lesson.time, today) : '',
      location: lesson.time?.location ?? '',
      cells: this.kinds.map((kind) => cellOf(plan, lesson, kind)),
    }));
  });

  protected readonly unplaced = computed(() =>
    (this.plan()?.unplaced ?? []).flatMap(({ file, kind }) => {
      const row = this.rowAt(file.path);
      return row ? [{ ...row, kind, kindName: kindName(kind) }] : [];
    }),
  );

  protected readonly others = computed(() =>
    (this.plan()?.others ?? []).flatMap((file) => this.rowAt(file.path) ?? []),
  );

  /** Unterordner; auf der Terminseite ohne die, deren Dateien schon in der Tabelle stehen. */
  private readonly folderRows = computed<readonly FolderRow[]>(() => {
    const folder = this.folder();
    if (!folder || !this.isReady()) return [];
    const hasLessons = this.plan() !== null;
    this.files();
    return sortedChildren(folder)
      .filter((child) => child instanceof VaultFolder)
      .filter((child) => !hasLessons || !isMaterialFolder(child.name))
      .map((child) => this.folderRow(child));
  });
  protected readonly lessonFolders = computed(() =>
    this.folderRows().filter(({ progress }) => progress !== null),
  );
  protected readonly plainFolders = computed(() =>
    this.folderRows().filter(({ progress }) => progress === null),
  );

  /** Ohne Termine die Dateien direkt im Ordner, sonst auf Wunsch alle darunter. */
  private readonly listed = computed(() => {
    const folder = this.folder();
    if (!folder) return [];
    if (this.plan()) return this.files();
    const isShown = this.isShown();
    this.files();
    return sortedChildren(folder).filter(
      (child): child is VaultFile => child instanceof VaultFile && isShown(child),
    );
  });
  protected readonly fileRows = computed(() => {
    const files = this.listed();
    return (this.showsAllRows() ? files : files.slice(0, MAX_FILES)).map((file) =>
      this.rowOf(file),
    );
  });
  protected readonly hiddenRows = computed(() => this.listed().length - this.fileRows().length);
  protected readonly showsFileList = computed(() => this.plan() === null || this.showsFiles());

  protected readonly taskGroups = computed(() => (this.isReady() ? this.tasks.groups() : []));

  /** Auch leer, wenn nur die Auswahl der Person die Aufgaben verbirgt: Sonst fehlte sie selbst. */
  protected readonly showsTasks = computed(
    () => this.taskGroups().length > 0 || (this.isReady() && this.tasks.hidesOthers()),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Um Mitternacht wird aus „kommt noch“ „heute“.
    const timer = setInterval(() => this.today.set(localDay()), MINUTE_MS);
    destroyRef.onDestroy(() => clearInterval(timer));
    effect((onCleanup) => {
      const visibility = this.session.workbench()?.fileVisibility;
      const stop = visibility?.onChange(() => this.visibilityVersion.update((count) => count + 1));
      onCleanup(() => stop?.());
    });
    effect((onCleanup) => {
      let current = true;
      onCleanup(() => (current = false));
      void this.loadNotes(() => current);
    });
    effect(() => {
      this.path();
      this.tasks.collapse();
    });
    effect((onCleanup) => {
      let current = true;
      onCleanup(() => (current = false));
      void this.loadTasks(() => current);
    });
    effect((onCleanup) => {
      this.calendar.version();
      let current = true;
      onCleanup(() => (current = false));
      void this.calendar.dates().then((dates) => current && this.dates.set(dates));
    });
  }

  protected openFile(file: VaultFile | MaterialFile, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(file.path, event);
  }

  protected openFolder(path: string, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const opened = this.session.workspace()?.showFolder(path, Keymap.isModEvent(event));
    void opened?.catch((error: unknown) => this.session.error.set(String(error)));
  }

  protected openCell(cell: Cell, event: MouseEvent): void {
    const [first] = cell.files;
    if (first && cell.files.length === 1) this.openFile(first, event);
    else if (event.type === 'click') this.chooseFile(cell, event);
  }

  protected createNote(lesson: Lesson, kind: MaterialKind, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const folder = this.folder();
    const plan = this.plan();
    if (!folder || !plan || (kind !== 'notes' && kind !== 'summary')) return;
    void this.actions.createNote(folder, plan, lesson, kind, event);
  }

  protected createUntitled(event: MouseEvent): void {
    const folder = this.folder();
    if (folder) void this.actions.createUntitled(folder, event);
  }

  protected editLessons(event: MouseEvent | KeyboardEvent): void {
    const folder = this.folder();
    if (folder) void this.actions.editLessons(folder, this.plan(), event);
  }

  protected adoptDates(): void {
    const folder = this.folder();
    const plan = this.plan();
    if (folder && plan) void this.actions.adoptDates(folder, plan);
  }

  protected openTask(task: OpenTask, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.navigation.revealRange(task.file.path, task.from, task.to, event, { follow: true });
  }

  /** Weitere Aktionen zum Ordner, samt denen, die Plugins beitragen. */
  protected showFolderMenu(event: MouseEvent): void {
    const folder = this.folder();
    const menu = this.createMenu();
    if (!folder || !menu) return;
    if (this.plan()) {
      menu.addItem({
        title: t('folderPage.newNote'),
        icon: 'file-plus',
        onClick: () => void this.actions.createUntitled(folder, event),
      });
    } else {
      menu.addItem({
        title: t('folderPage.createSessions'),
        icon: 'calendar-days',
        onClick: (choice) => this.editLessons(choice),
      });
    }
    if (folder.path !== '/') {
      this.session
        .workbench()
        ?.fileMenus.contribute(menu, { entry: folder, source: 'file-explorer-context-menu' });
    }
    showBelow(menu, event);
  }

  protected showFileMenu(path: string, kind: MaterialKind | null, event: MouseEvent): void {
    const file = this.session.vault()?.getFile(path);
    const menu = this.createMenu();
    if (!file || !menu) return;
    menu.addItem({
      title: t('menu.openInNewTab'),
      icon: 'plus',
      onClick: () => void this.session.workspace()?.showFile(file.path, 'tab'),
    });
    // Ein Profil kann alle Spalten ausblenden.
    if (this.plan() && this.kinds.length > 0) {
      menu.addItem({
        title: t('folderPage.assignToSession'),
        icon: 'calendar-days',
        submenu: this.assignMenu(file, kind),
        onClick: () => undefined,
      });
    }
    this.session
      .workbench()
      ?.fileMenus.contribute(menu, { entry: file, source: 'file-explorer-context-menu' });
    menu.showAtMouseEvent(event);
  }

  protected showCellMenu(cell: Cell, event: MouseEvent): void {
    const [first] = cell.files;
    if (first && cell.files.length === 1) this.showFileMenu(first.path, cell.kind, event);
  }

  protected showAssignMenu(file: VaultFile, kind: MaterialKind | null, event: MouseEvent): void {
    showBelow(this.assignMenu(file, kind), event);
  }

  /** Mehrere Dateien einer Art: erst auswählen, welche. */
  private chooseFile(cell: Cell, event: MouseEvent): void {
    const menu = this.createMenu();
    if (!menu) return;
    for (const file of cell.files) {
      menu.addItem({
        title: file.extension === 'md' ? file.basename : `${file.basename}.${file.extension}`,
        icon: fileIcon(file.extension),
        onClick: (choice) =>
          this.navigation.followFile(file.path, choice instanceof MouseEvent ? choice : event),
      });
    }
    showBelow(menu, event);
  }

  /** Alle Termine zur Auswahl; steht die Art nicht fest, wählt man sie zuerst. */
  private assignMenu(file: VaultFile, kind: MaterialKind | null): Menu {
    const menu = this.createMenu() ?? new Menu();
    const folder = this.folder();
    const plan = this.plan();
    if (!folder || !plan) return menu;
    const assign = (assignment: LessonAssignment | null) =>
      void this.actions.assign(folder, plan, file, assignment);
    if (kind) {
      this.addLessons(menu, plan, file, kind, assign);
    } else {
      for (const each of this.kinds) {
        const lessons = this.createMenu() ?? new Menu();
        this.addLessons(lessons, plan, file, each, assign);
        menu.addItem({
          title: t('folderPage.assignAs', { kind: kindName(each) }),
          submenu: lessons,
          onClick: () => undefined,
        });
      }
    }
    const isAssigned = plan.assigned.has(file.path);
    menu.addSeparator();
    if (kind) {
      menu.addItem({
        title: t('folderPage.noSession'),
        onClick: () => assign({ number: null, kind }),
      });
    }
    if (isAssigned) {
      menu.addItem({ title: t('folderPage.recognizeByName'), onClick: () => assign(null) });
    }
    return menu;
  }

  private addLessons(
    menu: Menu,
    plan: LessonPlan,
    file: VaultFile,
    kind: MaterialKind,
    assign: (assignment: LessonAssignment) => void,
  ): void {
    for (const { number, topic, files } of plan.lessons) {
      menu.addItem({
        title: topic
          ? t('lessons.sessionNamed', { number, topic })
          : t('lessons.session', { number }),
        checked: files[kind]?.some(({ path }) => path === file.path) ?? false,
        onClick: () => assign({ number, kind }),
      });
    }
    const next = (plan.lessons.at(-1)?.number ?? 0) + 1;
    menu.addSeparator().addItem({
      title: t('folderPage.newSession', { number: next }),
      icon: 'plus',
      onClick: () => assign({ number: next, kind }),
    });
  }

  private createMenu(): Menu | null {
    const workbench = this.session.workbench();
    return workbench ? new Menu(workbench.icons) : null;
  }

  private planOf(folder: VaultFolder, files: readonly VaultFile[]): LessonPlan | null {
    const metadataCache = this.session.metadataCache();
    if (!metadataCache) return null;
    return folderPlan({
      folder,
      files,
      note: this.notes()?.texts.get(lessonNotePath(folder)) ?? null,
      metadataCache,
      today: this.today(),
      calendar: this.dates()?.get(folder.path) ?? null,
    });
  }

  private folderRow(folder: VaultFolder): FolderRow {
    const files = filesUnder(folder, this.isShown());
    const plan = this.planOf(folder, files);
    const count = t('folderPage.files', { count: files.length });
    if (!plan) return { folder, count, progress: null, exam: '' };
    const { expected, missing, exam } = plan;
    return {
      folder,
      count: `${t('folderPage.sessions', { count: plan.lessons.length })}, ${count}`,
      progress: {
        text:
          missing === 0
            ? t('folderPage.complete')
            : t('folderPage.missingCount', { count: missing }),
        percent: expected === 0 ? 100 : Math.round(((expected - missing) / expected) * 100),
      },
      exam: exam ? longDay(exam) : '',
    };
  }

  private rowAt(path: string): FileRow | null {
    const file = this.session.vault()?.getFile(path);
    return file ? this.rowOf(file) : null;
  }

  private rowOf(file: VaultFile): FileRow {
    const folder = this.folder();
    return {
      file,
      label: file.extension === 'md' ? entryLabel(file) : file.basename,
      icon: fileIcon(file.extension),
      type: fileType(file.extension),
      where: folder ? foldersBetween(folder, file).join(' / ') : '',
      modified: shortDay(localDay(new Date(file.stat.mtime)), this.today()),
    };
  }

  /** Liest `Termine.md` des Ordners und seiner Unterordner, neu nach jeder Änderung im Vault. */
  private async loadNotes(isCurrent: () => boolean): Promise<void> {
    this.session.treeVersion();
    this.session.metadataVersion();
    const vault = this.session.vault();
    const folder = this.folder();
    if (!vault || !folder) return;
    const folders = [folder, ...folder.children.filter((child) => child instanceof VaultFolder)];
    const found = folders.flatMap((each) => vault.getFile(lessonNotePath(each)) ?? []);
    const texts = new Map<string, string>();
    for (const file of found) {
      // Eine unlesbare Notiz gilt als fehlend; die Dateinamen reichen für eine brauchbare Seite.
      const text = await vault.cachedRead(file).catch(() => null);
      if (text !== null) texts.set(file.path, text);
    }
    if (!isCurrent()) return;
    this.notes.update((before) =>
      before?.folder === folder && haveSameEntries(before.texts, texts)
        ? before
        : { folder, texts },
    );
  }

  private async loadTasks(isCurrent: () => boolean): Promise<void> {
    const tasks = await this.tasks.read(this.files(), isCurrent);
    if (tasks) this.tasks.set(tasks);
  }
}

function cellOf(plan: LessonPlan, lesson: Lesson, kind: MaterialKind): Cell {
  const files = lesson.files[kind] ?? [];
  const name = kindName(kind);
  const isMissing = files.length === 0 && lesson.state === 'past' && plan.usedKinds.has(kind);
  const [first] = files;
  const isNote = kind === 'notes' || kind === 'summary';
  return {
    kind,
    name,
    files,
    icon: files.length === 1 && first ? fileIcon(first.extension) : 'files',
    label:
      files.length === 1 && first
        ? fileType(first.extension)
        : t('folderPage.files', { count: files.length }),
    offersNote: isNote && files.length === 0 && lesson.state !== 'future',
    isMissing,
  };
}

/** „Heute, 18:00–21:15, A/1.02“. */
function dayAndTime(day: string, time: CalendarDate | null, today: string): string {
  const date = day === today ? t('days.today') : shortDay(day, today, { weekday: true });
  return [date, whenAndWhere(time)].filter(Boolean).join(', ');
}

function examText({ exam, calendar }: LessonPlan, today: string): string {
  if (!exam) return '';
  const days = daysBetween(today, exam);
  if (days < 0) return t('folderPage.examWas', { date: longDay(exam) });
  const planned = calendar?.exam ?? null;
  const isSame = planned?.day === exam;
  const when = [longDay(exam), isSame ? whenAndWhere(planned) : '', daysLeft(days)];
  const text = t('folderPage.examOn', { when: when.filter(Boolean).join(', ') });
  return planned && !isSame
    ? `${text} ${t('folderPage.calendarSays', { date: longDay(planned.day) })}`
    : text;
}

function submissionTexts({ calendar }: LessonPlan, today: string): string[] {
  return (calendar?.submissions ?? [])
    .filter(({ day }) => day >= today)
    .map(({ day }) =>
      t('folderPage.submissionOn', { date: longDay(day), left: daysLeft(daysBetween(today, day)) }),
    );
}

function daysLeft(days: number): string {
  if (days === 0) return t('days.todayInText');
  return days === 1 ? t('days.tomorrowInText') : t('days.left', { count: days });
}

function missingText({ expected, missing }: LessonPlan): string {
  if (expected === 0) return '';
  return missing === 0
    ? t('folderPage.completeSoFar')
    : t('folderPage.missingSoFar', { count: missing });
}

function haveSameEntries(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...a].every(([key, value]) => b.get(key) === value);
}

/** Klappt ein Menü unter dem Knopf auf, der es öffnet. */
function showBelow(menu: Menu, event: MouseEvent): void {
  const button = event.currentTarget as HTMLElement;
  const { left, bottom } = button.getBoundingClientRect();
  menu.showAtPosition({ x: left, y: bottom + 4 }, button.ownerDocument);
}
