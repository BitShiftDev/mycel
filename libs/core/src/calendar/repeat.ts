import ICAL from 'ical.js';

/**
 * Wiederholungen, die das Formular anbietet. `keep` steht für eine Regel aus einem anderen Programm,
 * die sich damit nicht ausdrücken lässt, etwa „jeden ersten Montag“; sie bleibt, wie sie ist.
 */
export type Repeat = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'keep';

const RULES = {
  daily: ['DAILY', 1],
  weekly: ['WEEKLY', 1],
  biweekly: ['WEEKLY', 2],
  monthly: ['MONTHLY', 1],
  yearly: ['YEARLY', 1],
} as const;

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Die Wiederholung eines Termins und ihr letzter Tag. */
export function repeatOf(event: ICAL.Component): {
  readonly repeat: Repeat;
  readonly until: string;
} {
  const rules = event.getAllProperties('rrule');
  if (rules.length === 0 && !event.hasProperty('rdate')) return { repeat: 'none', until: '' };
  const [rule] = rules.map((property) => property.getFirstValue() as ICAL.Recur);
  if (!rule || rules.length > 1 || event.hasProperty('rdate') || rule.count) {
    return { repeat: 'keep', until: '' };
  }
  const start = event.getFirstPropertyValue('dtstart') as ICAL.Time;
  const known = Object.entries(RULES).find(
    ([, [freq, interval]]) => rule.freq === freq && rule.interval === interval,
  );
  return {
    repeat: known && followsStart(rule, start) ? (known[0] as Repeat) : 'keep',
    until: rule.until ? untilDay(rule.until) : '',
  };
}

/** Ob die Regel nur wiederholt, was schon der Beginn sagt: „jeden Mittwoch“ ab einem Mittwoch. */
function followsStart({ parts }: ICAL.Recur, { year, month, day }: ICAL.Time): boolean {
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const expected: Record<string, unknown> = { BYDAY: weekday, BYMONTHDAY: day, BYMONTH: month };
  return Object.entries(parts).every(
    ([name, values]) =>
      Array.isArray(values) && values.length === 1 && values[0] === expected[name],
  );
}

/** Die Regel für einen Termin, dessen Beginn schon feststeht; `null`, wenn keine zu setzen ist. */
export function ruleFor(event: ICAL.Component, repeat: Repeat, until: string): ICAL.Recur | null {
  if (repeat === 'none') return null;
  const start = event.getFirstPropertyValue('dtstart') as ICAL.Time;
  if (repeat === 'keep') {
    const rule = (event.getFirstPropertyValue('rrule') as ICAL.Recur | null)?.clone();
    if (!rule?.until) return null;
    rule.until = untilTime(until, start);
    return rule;
  }
  const [freq, interval] = RULES[repeat];
  return ICAL.Recur.fromData({
    freq,
    interval,
    ...(until ? { until: untilTime(until, start) } : {}),
  });
}

/** Ob ein Termin der Serie an diesem letzten Tag oder davor beginnt. */
export function startsWithin(time: ICAL.Time, until: string): boolean {
  return until === '' || time.toJSDate() < new Date(`${until}T23:59:59.999`);
}

/** Das Ende muss dieselbe Art Zeit sein wie der Beginn: Tag, Ortszeit oder sonst UTC. */
function untilTime(day: string, start: ICAL.Time): ICAL.Time {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  if (start.isDate) return ICAL.Time.fromData({ year, month, day: date, isDate: true });
  if (start.zone !== ICAL.Timezone.localTimezone) {
    return ICAL.Time.fromJSDate(new Date(`${day}T23:59:59`), true);
  }
  return ICAL.Time.fromData(
    { year, month, day: date, hour: 23, minute: 59, second: 59 },
    ICAL.Timezone.localTimezone,
  );
}

function untilDay(until: ICAL.Time): string {
  const date = until.toJSDate();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
