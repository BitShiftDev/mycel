import type { FilingFolder, FilingModule } from '@mycel/core/lessons';
import { knownProfiles, ownTerms } from '@mycel/i18n';
import { groupTasks, type OpenTask } from './open-tasks';

/** Ein Ordner, dessen Aufgaben zusammen stehen. */
export interface Project {
  readonly path: string;
  readonly name: string;
}

/** Offene Aufgaben eines Projekts, das Dringendste zuerst. */
export interface ProjectTasks {
  /** `null` für Aufgaben, die zu keinem Projekt gehören. */
  readonly project: Project | null;
  readonly tasks: readonly OpenTask[];
}

/** Wie viele Aufgaben je Projekt und wie viele Projekte zuerst zu sehen sind. */
const FIRST_TASKS = 4;
const FIRST_PROJECTS = 6;

/** Ordner, deren Unterordner Projekte sind, auch solange darin noch keine Termine stehen. */
// check:texts Daten: Namen von Ordnern im Vault.
const PROJECT_FOLDERS = /^(?:projekte|projects)$/i;

/** Dazu zählt auch das eigene Wort eines Profils, etwa „Baustellen“. */
export function isProjectFolder(name: string): boolean {
  const plain = (text: string) => text.normalize('NFC').trim().toLowerCase();
  return (
    PROJECT_FOLDERS.test(name) ||
    knownProfiles()
      .flatMap(ownTerms)
      .some(({ area }) => area && plain(area[1]) === plain(name))
  );
}

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/**
 * Was als Projekt zählt: Ordner mit Terminen oder Unterlagen, dazu die Ordner daneben und alles in
 * „Projekte“. Neben einem Projekt im Stamm liegt Beliebiges, das zählt nicht.
 */
export function projectsIn(
  modules: readonly Pick<FilingModule, 'path' | 'name'>[],
  folders: readonly Pick<FilingFolder, 'path' | 'name'>[],
): Project[] {
  const own = modules.filter(({ path, name }) => path !== '/' && !isProjectFolder(name));
  const parents = new Set(own.map(({ path }) => parentOf(path)).filter(Boolean));
  const beside = folders.filter(({ path }) => {
    const parent = parentOf(path);
    return parents.has(parent) || isProjectFolder(parent.split('/').at(-1)!);
  });
  return [...own, ...beside].map(({ path, name }) => ({ path, name }));
}

/**
 * Ordnet Aufgaben dem innersten Projekt zu, in dem ihre Notiz liegt. Zuerst kommt das Projekt mit
 * der dringendsten Aufgabe, bei Gleichstand gilt die Reihenfolge der Aufgaben.
 */
export function groupByProject(
  tasks: readonly OpenTask[],
  projects: readonly Project[],
  today: string,
): ProjectTasks[] {
  const byPath = new Map(projects.map((project) => [project.path, project]));
  const groups = new Map<Project | null, OpenTask[]>();
  for (const task of tasks) {
    let path = parentOf(task.file.path);
    while (path !== '' && !byPath.has(path)) path = parentOf(path);
    const project = byPath.get(path) ?? null;
    const known = groups.get(project);
    if (known) known.push(task);
    else groups.set(project, [task]);
  }
  return [...groups]
    .map(([project, own]) => ({
      project,
      tasks: groupTasks(own, today).flatMap((group) => group.tasks),
    }))
    .sort((a, b) => earliest(a).localeCompare(earliest(b)));
}

/** Der früheste Tag, bis zu dem etwas fertig sein soll; ohne Datum hinter allen anderen. */
function earliest({ tasks }: ProjectTasks): string {
  return tasks.reduce((first, { due }) => (due !== null && due < first ? due : first), '9999');
}

/** Was von den Projekten zu sehen ist; `extra` zählt, wie viel man dazugeholt hat. */
export function shownProjects(
  groups: readonly ProjectTasks[],
  extra: number,
): { readonly projects: readonly ProjectTasks[]; readonly more: number } {
  const projects = groups
    .slice(0, FIRST_PROJECTS + extra)
    .map(({ project, tasks }) => ({ project, tasks: tasks.slice(0, FIRST_TASKS + extra) }));
  const count = (all: readonly ProjectTasks[]) =>
    all.reduce((sum, each) => sum + each.tasks.length, 0);
  return { projects, more: count(groups) - count(projects) };
}
