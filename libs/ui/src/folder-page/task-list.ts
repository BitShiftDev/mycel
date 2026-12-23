import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Menu, showNotice, templatesSettingsFromJson, type Workbench } from '@mycel/api-v2';
import { askForText } from '@mycel/api-v2/editor-tools';
import type { VaultConfig, VaultFile, VaultFolder } from '@mycel/core';
import { isStudyPlanPath, isStudyTask } from '@mycel/core/study';
import { currentProfile, t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import { TEMPLATES_ID } from '../templates/templates-id';
import { showError } from '../workspace/offer-undo';
import {
  excludedTasks,
  groupTasks,
  isExcluded,
  shownTasks,
  TaskReader,
  TASKS_CONFIG_ID,
  type OpenTask,
} from './open-tasks';
import { localDay } from './folder-content';
import { groupByProject, shownProjects, type Project } from './project-tasks';
import { TaskAssignment } from './task-assignment';
import { countPeople, matchesFilter, personOf, type PeopleFilter } from './task-people';

/** Wie viele Aufgaben je Gruppe „weitere anzeigen“ dazuholt. */
const STEP = 50;
const UNDO_MS = 8000;

/** Einheiten der Lernpläne stehen unter „Heute lernen“, nicht noch einmal als Aufgabe. */
function isStudyUnit({ file, text }: OpenTask): boolean {
  return isStudyPlanPath(file.path) && isStudyTask(text);
}

/** Was die Listen auslassen; Vorlagen enthalten keine echten Aufgaben. */
function skippedPaths(config: VaultConfig): readonly string[] {
  const { folder } = templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));
  const excluded = excludedTasks(config);
  return folder === '' ? excluded : [...excluded, `/${folder}`];
}

/**
 * Die Liste offener Aufgaben für „Heute“ und die Ordnerseite: ohne ausgeblendete Notizen, nach
 * Fälligkeit geordnet. Jede Seite stellt sich ihre eigene bereit (`providers`).
 */
@Injectable()
export class TaskList {
  private readonly session = inject(VaultSession);
  private readonly assignment = inject(TaskAssignment);
  private readonly reader = new TaskReader();
  private readonly settingsVersion = signal(0);
  private readonly tasks = signal<readonly OpenTask[] | null>(null);
  private readonly today = signal(localDay());
  private readonly extra = signal(0);

  /** Projekte, nach denen die Liste geordnet ist; `null` ordnet nur nach Fälligkeit. */
  private readonly projectFolders = signal<readonly Project[] | null>(null);

  /** Alle Zuständigen, auch die, deren Aufgaben gerade nicht zu sehen sind. */
  readonly people = computed(() => countPeople(this.tasks() ?? []));
  readonly filter = computed(() => this.assignment.filter());
  private readonly filtered = computed(() => {
    const filter = this.filter();
    return (this.tasks() ?? []).filter((task) => matchesFilter(task, filter));
  });

  private readonly shown = computed(() =>
    shownTasks(groupTasks(this.filtered(), this.today()), this.extra()),
  );
  private readonly shownByProject = computed(() => {
    const folders = this.projectFolders();
    if (!folders) return null;
    return shownProjects(groupByProject(this.filtered(), folders, this.today()), this.extra());
  });
  readonly groups = computed(() => this.shown().groups);
  /** Dieselben Aufgaben je Projekt, sobald {@link setProjects} gerufen ist. */
  readonly projects = computed(() => this.shownByProject()?.projects ?? []);
  readonly more = computed(() => (this.shownByProject() ?? this.shown()).more);
  /** Ob es Aufgaben gibt, die nur wegen der gewählten Person fehlen. */
  readonly hidesOthers = computed(
    () => this.filter() !== null && this.filtered().length < (this.tasks()?.length ?? 0),
  );
  /** Ob die Notizen schon gelesen sind. */
  readonly isLoaded = computed(() => this.tasks() !== null);

  constructor() {
    const timer = setInterval(() => this.today.set(localDay()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect((onCleanup) => {
      const stop = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === TASKS_CONFIG_ID || id === TEMPLATES_ID)
          this.settingsVersion.update((count) => count + 1);
      });
      onCleanup(() => stop?.());
    });
  }

  /**
   * Liest die Aufgaben aus diesen Dateien; `null`, wenn der Aufruf überholt oder der Vault noch
   * nicht so weit ist. In einem `effect` aufgerufen, folgt er Notizen und Einstellungen.
   */
  async read(files: readonly VaultFile[], isCurrent: () => boolean) {
    this.session.metadataVersion();
    this.settingsVersion();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    const config = this.session.workbench()?.config;
    // Während der Index entsteht, änderte sich die Liste mit jeder Notiz.
    if (!vault || !metadataCache || !config || this.session.indexing()) return null;
    const skipped = skippedPaths(config);
    const notes = files.filter(({ path }) => path.endsWith('.md') && !isExcluded(path, skipped));
    const tasks = await this.reader.read(notes, vault, metadataCache, isCurrent);
    // Im Profil „Arbeit“ gibt es „Heute lernen“ nicht; dort bleiben sie Aufgaben.
    return currentProfile() === 'study'
      ? (tasks?.filter((task) => !isStudyUnit(task)) ?? null)
      : tasks;
  }

  set(tasks: readonly OpenTask[]): void {
    this.tasks.set(tasks);
  }

  setProjects(projects: readonly Project[]): void {
    this.projectFolders.set(projects);
  }

  offersPeople(): boolean {
    return this.assignment.isOffered();
  }

  choosePeople(filter: PeopleFilter): void {
    this.assignment.choose(filter);
    this.collapse();
  }

  /** Zurück zur kurzen Liste, etwa für einen anderen Ordner. */
  collapse(): void {
    this.extra.set(0);
  }

  showMore(): void {
    this.extra.update((count) => count + STEP);
  }

  /** Zuständige ändern und Aufgaben dieser Notiz oder ihres Ordners ausblenden. */
  showMenu(task: OpenTask, event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    event.preventDefault();
    const { file } = task;
    const menu = new Menu(workbench.icons);
    if (this.offersPeople()) {
      menu.addItem({
        title: t('openTasks.assignee'),
        icon: 'circle-check',
        submenu: this.peopleMenu(task, workbench),
        onClick: () => undefined,
      });
      menu.addSeparator();
    }
    menu.addItem({
      title: t('openTasks.hideFromNote', { name: file.basename }),
      icon: 'eye-off',
      onClick: () => void this.exclude(file),
    });
    const { parent } = file;
    if (parent && parent.path !== '/') {
      menu.addItem({
        title: t('openTasks.hideInFolder', { name: parent.name }),
        icon: 'eye-off',
        onClick: () => void this.exclude(parent),
      });
    }
    menu.addSeparator().addItem({
      title: t('openTasks.manageHidden'),
      icon: 'settings',
      onClick: () => workbench.settingsDialog?.open(TASKS_CONFIG_ID),
    });
    menu.showAtMouseEvent(event);
  }

  private peopleMenu(task: OpenTask, workbench: Workbench): Menu {
    const menu = new Menu(workbench.icons);
    for (const { person } of this.people()) {
      menu.addItem({
        title: person.name,
        checked: task.people.some(({ key }) => key === person.key),
        onClick: () => void this.assignment.toggle(task, person),
      });
    }
    if (this.people().length > 0) menu.addSeparator();
    menu.addItem({
      title: t('openTasks.assignOther'),
      icon: 'plus',
      onClick: () => void this.assignOther(task, workbench),
    });
    return menu;
  }

  private async assignOther(task: OpenTask, { document, keymap }: Workbench): Promise<void> {
    const answer = await askForText({
      document,
      keymap,
      title: t('openTasks.whoIsAssigned'),
      placeholder: t('openTasks.personExample'),
      submitLabel: t('openTasks.assign'),
    });
    const name = (answer ?? '')
      .replace(/[@[\]|#^/\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Wer schon dasteht, soll nicht durch nochmaliges Eintragen verschwinden.
    if (name === '' || task.people.some(({ key }) => key === personOf(name).key)) return;
    await this.assignment.toggle(task, personOf(name));
  }

  private async exclude({ path, name }: VaultFile | VaultFolder): Promise<void> {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const { config, document } = workbench;
    const before = excludedTasks(config);
    const save = (excluded: readonly string[]) =>
      config
        .updatePluginOptions(TASKS_CONFIG_ID, { excluded })
        .catch((error: unknown) => showError(document, t('openTasks.saveFailed'), error));
    // Mit `/` ist der Eintrag ein Pfad und trifft nichts, was nur ähnlich heißt.
    await save([...before, path.includes('/') ? path : `/${path}`]);
    showNotice(document, t('openTasks.hidden', { name }), {
      duration: UNDO_MS,
      action: { label: t('common.undo'), run: () => void save(before) },
    });
  }
}
