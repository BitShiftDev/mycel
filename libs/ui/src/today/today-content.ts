import type { VaultFile } from '@mycel/core';
import type { FilingModule, Lesson, LessonPlan } from '@mycel/core/lessons';
import { daysBetween, shortDay } from '../folder-page/folder-content';
import { taskText } from '../folder-page/open-tasks';

/** Ein Fach mit Terminen. */
export type PlannedModule = Pick<FilingModule, 'path' | 'name'> & { readonly plan: LessonPlan };

export interface NextLesson {
  readonly module: PlannedModule;
  readonly lesson: Lesson & { readonly date: string };
}

export interface NextExam {
  readonly module: PlannedModule;
  readonly date: string;
}

export function plannedModules(modules: readonly FilingModule[]): PlannedModule[] {
  return modules.flatMap(({ path, name, plan }) => (plan ? [{ path, name, plan }] : []));
}

/** Alle Vorlesungen am nächsten Tag, an dem eine stattfindet; heute zählt mit. */
export function nextLessons(modules: readonly PlannedModule[], today: string): NextLesson[] {
  const coming = modules.flatMap((module) =>
    module.plan.lessons.flatMap((lesson) =>
      lesson.date !== null && lesson.date >= today
        ? [{ module, lesson: { ...lesson, date: lesson.date } }]
        : [],
    ),
  );
  const day = coming.reduce<string | null>(
    (first, { lesson }) => (first === null || lesson.date < first ? lesson.date : first),
    null,
  );
  return coming.filter(({ lesson }) => lesson.date === day);
}

/** Klausuren, die noch kommen, die nächste zuerst. */
export function nextExams(modules: readonly PlannedModule[], today: string): NextExam[] {
  return modules
    .flatMap((module) => {
      const { exam } = module.plan;
      return exam !== null && exam >= today ? [{ module, date: exam }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** „heute“, „morgen“, „in 9 Tagen“. */
export function daysUntil(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return 'heute';
  return days === 1 ? 'morgen' : `in ${days} Tagen`;
}

/** Wann die Vorlesung ist: „Heute“, „Morgen“, sonst „Mi., 9. Dez.“. */
export function lessonDay(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return 'Heute';
  return days === 1 ? 'Morgen' : shortDay(day, today, { weekday: true });
}

/** „Mittwoch, 2. Dezember“. */
export function dayHeading(day: string): string {
  return new Intl.DateTimeFormat('de', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(day));
}

/** Zuletzt geänderte Dateien, neueste zuerst. */
export function byLastChange(files: readonly VaultFile[]): VaultFile[] {
  return [...files].sort((a, b) => b.stat.mtime - a.stat.mtime);
}

/** Die letzten Zeilen einer Notiz als einfacher Text, ohne Kopf, Überschriften und Aufgaben. */
export function lastLines(text: string, count: number): string[] {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---[^\S\n]*(?:\n|$)/, '');
  return body
    .split('\n')
    .filter((line) => !/^\s*(?:#{1,6}\s|(?:[-*+]|\d+[.)])\s+\[.\]|```|%%|---\s*$)/.test(line))
    .map((line) => taskText(line.replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?/, '')))
    .filter((line) => line !== '')
    .slice(-count);
}

/** Hängt einen Gedanken als Listenpunkt ans Ende einer Notiz. */
export function withThought(text: string, thought: string): string {
  const body = text.trimEnd();
  const item = `- ${thought.replace(/\s+/g, ' ').trim()}\n`;
  if (body === '') return item;
  const last = body.slice(body.lastIndexOf('\n') + 1);
  // Direkt unter einem Absatz verschmölze der Punkt mit ihm, unter einer Liste gehört er dazu.
  return `${body}${/^\s*(?:[-*+]|\d+[.)])\s/.test(last) ? '\n' : '\n\n'}${item}`;
}
