import type { VaultFile } from '@mycel/core';
import type { CalendarDate, FilingModule, Lesson, LessonPlan } from '@mycel/core/lessons';
import { formatDate, t } from '@mycel/i18n';
import { daysBetween, shortDay } from '../folder-page/folder-content';
import { LEADING_DAY, taskText } from '../folder-page/open-tasks';

/** Ein Fach mit Terminen. */
export type PlannedModule = Pick<FilingModule, 'path' | 'name'> & { readonly plan: LessonPlan };

export interface NextLesson {
  readonly module: PlannedModule;
  readonly day: string;
  /** Uhrzeit und Raum, wenn sie im Kalender stehen. */
  readonly time: CalendarDate | null;
  /** `null`, wenn der Kalender eine Vorlesung nennt, deren Nummer offen ist. */
  readonly lesson: Lesson | null;
}

export interface NextExam {
  readonly module: PlannedModule;
  readonly date: string;
  readonly time: CalendarDate | null;
  readonly isSubmission: boolean;
}

export function plannedModules(modules: readonly FilingModule[]): PlannedModule[] {
  return modules.flatMap(({ path, name, plan }) => (plan ? [{ path, name, plan }] : []));
}

/** Alle Vorlesungen am nächsten Tag, an dem eine stattfindet; heute zählt mit. */
export function nextLessons(modules: readonly PlannedModule[], today: string): NextLesson[] {
  const coming = modules
    .flatMap((module): NextLesson[] => {
      const { lessons, calendar } = module.plan;
      return [
        ...lessons.flatMap((lesson) =>
          lesson.date === null ? [] : [{ module, day: lesson.date, time: lesson.time, lesson }],
        ),
        ...(calendar?.loose ?? []).map(({ date, number }) => {
          const lesson = lessons.find((each) => each.number === number);
          // Der Tag aus dem Kalender gehört auch in den Namen einer neuen Mitschrift.
          return {
            module,
            day: date.day,
            time: date,
            lesson: lesson ? { ...lesson, date: date.day } : null,
          };
        }),
      ];
    })
    .filter(({ day }) => day >= today);
  const first = coming.reduce<string | null>(
    (day, next) => (day === null || next.day < day ? next.day : day),
    null,
  );
  return coming
    .filter(({ day }) => day === first)
    .sort((a, b) => (a.time?.start ?? Infinity) - (b.time?.start ?? Infinity) || 0);
}

/** Klausuren und Abgaben, die noch kommen, die nächste zuerst. */
export function nextExams(modules: readonly PlannedModule[], today: string): NextExam[] {
  return modules
    .flatMap((module): NextExam[] => {
      const { exam, calendar } = module.plan;
      const time = calendar?.exam?.day === exam ? (calendar?.exam ?? null) : null;
      return [
        ...(exam === null ? [] : [{ module, date: exam, time, isSubmission: false }]),
        ...(calendar?.submissions ?? []).map((date) => ({
          module,
          date: date.day,
          time: date,
          isSubmission: true,
        })),
      ];
    })
    .filter(({ date }) => date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** „heute“, „morgen“, „in 9 Tagen“. */
export function daysUntil(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return t('days.todayInText');
  return days === 1 ? t('days.tomorrowInText') : t('days.inDays', { count: days });
}

/** Wann die Vorlesung ist: „Heute“, „Morgen“, sonst „Mi., 9. Dez.“. */
export function lessonDay(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return t('days.today');
  return days === 1 ? t('days.tomorrow') : shortDay(day, today, { weekday: true });
}

/** Der Text einer Aufgabe ohne das Datum am Anfang; das steht auf „Heute“ schon darunter. */
export function withoutDay(text: string): string {
  return text.replace(LEADING_DAY, '') || text;
}

/** „Mittwoch, 2. Dezember“. */
export function dayHeading(day: string): string {
  return formatDate(new Date(day), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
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
