import type { EventDraft } from '@mycel/core/calendar';
import { localDay } from '../folder-page/folder-content';

const HOUR_MS = 60 * 60_000;

/** Beginn und Ende im Formular. */
type Span = Pick<EventDraft, 'startDay' | 'startTime' | 'endDay' | 'endTime'>;

/** Ein leerer Termin ab der nächsten vollen Stunde, eine Stunde lang. */
export function newDraft(now = new Date()): EventDraft {
  const start = new Date(now);
  start.setHours(now.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + HOUR_MS);
  return {
    title: '',
    location: '',
    description: '',
    allDay: false,
    startDay: localDay(start),
    startTime: clock(start),
    endDay: localDay(end),
    endTime: clock(end),
    repeat: 'none',
    until: '',
  };
}

/** Ein leerer Termin an einem Tag, eine Stunde lang; ohne Uhrzeit heute bald und sonst ab 9 Uhr. */
export function draftOn(day: string, minute: number | null, now = new Date()): EventDraft {
  // Nach 23 Uhr läge die nächste volle Stunde schon am nächsten Tag.
  if (minute === null && day === localDay(now) && now.getHours() < 23) return newDraft(now);
  const start = new Date(`${day}T00:00`);
  start.setMinutes(minute ?? 9 * 60);
  const end = new Date(start.getTime() + HOUR_MS);
  return {
    ...newDraft(now),
    startDay: day,
    startTime: clock(start),
    endDay: localDay(end),
    endTime: clock(end),
  };
}

/** Was am Termin noch nicht stimmt; leer, wenn er sich speichern lässt. */
export function draftProblem(draft: EventDraft): string {
  const { title, allDay, startDay, startTime, endDay, endTime, until } = draft;
  if (title.trim() === '') return 'Wie heißt der Termin?';
  if (!startDay || !endDay) return 'Beginn und Ende brauchen einen Tag.';
  if (!allDay && (!startTime || !endTime)) return 'Beginn und Ende brauchen eine Uhrzeit.';
  if (endDay < startDay || (!allDay && `${endDay}${endTime}` < `${startDay}${startTime}`)) {
    return 'Das Ende liegt vor dem Beginn.';
  }
  if (repeats(draft) && until && until < startDay) {
    return 'Die Serie endet vor dem ersten Termin.';
  }
  return '';
}

/** Ob das Formular ein Ende der Serie anbietet; eine fremde Regel bleibt, wie sie ist. */
export function repeats({ repeat }: Pick<EventDraft, 'repeat'>): boolean {
  return repeat !== 'none' && repeat !== 'keep';
}

/** So kommt der Termin in die Datei: ohne Angaben, die das Formular nur ausgeblendet hat. */
export function finishedDraft(draft: EventDraft): EventDraft {
  return {
    ...draft,
    ...(draft.allDay ? { startTime: '', endTime: '' } : {}),
    ...(draft.repeat === 'none' ? { until: '' } : {}),
  };
}

/** Schiebt das Ende mit, wenn der Beginn rückt, damit die Dauer bleibt. */
export function withMovedEnd<T extends Span>(before: Span, draft: T): T {
  const from = instant(before.startDay, before.startTime);
  const to = instant(draft.startDay, draft.startTime);
  const end = instant(draft.endDay, draft.endTime);
  if (Number.isNaN(from + to + end)) return draft;
  const moved = new Date(end + to - from);
  return {
    ...draft,
    endDay: localDay(moved),
    ...(draft.endTime ? { endTime: clock(moved) } : {}),
  };
}

function instant(day: string, time: string): number {
  return new Date(`${day}T${time || '00:00'}`).getTime();
}

function clock(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
