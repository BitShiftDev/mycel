import ICAL from 'ical.js';

/** Windows-Namen, wie Outlook und Exchange sie schreiben, für die Zonen, die hier vorkommen. */
const WINDOWS_ZONES: Readonly<Record<string, string>> = {
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris',
  'GMT Standard Time': 'Europe/London',
  'FLE Standard Time': 'Europe/Kiev',
  'GTB Standard Time': 'Europe/Bucharest',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Pacific Standard Time': 'America/Los_Angeles',
};

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    return null;
  }
}

/** Eine Zeitzone, deren Regeln das System kennt statt der Kalenderdatei. */
class SystemTimezone extends ICAL.Timezone {
  constructor(
    name: string,
    private readonly formatter: Intl.DateTimeFormat,
  ) {
    super({ tzid: name });
  }

  override utcOffset(time: ICAL.Time): number {
    const { year, month, day, hour, minute, second } = time;
    const wall = Date.UTC(year, month - 1, day, hour, minute, second);
    // Der Versatz hängt vom Zeitpunkt ab, der Zeitpunkt vom Versatz: Zwei Schritte genügen.
    return this.offsetAt(wall - this.offsetAt(wall) * 1000);
  }

  private offsetAt(instant: number): number {
    const parts: Record<string, number> = {};
    for (const { type, value } of this.formatter.formatToParts(instant)) {
      parts[type] = Number(value);
    }
    const { year, month, day, hour, minute, second } = parts as Record<
      'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
      number
    >;
    return (Date.UTC(year, month - 1, day, hour, minute, second) - instant) / 1000;
  }
}

/**
 * Macht `ical.js` die Zeitzonen bekannt, die ein Kalender nennt, aber nicht mitliefert. Ohne das
 * ignoriert es die Zone, und ein Termin um 18 Uhr in Berlin stünde überall bei 18 Uhr. Eine
 * Definition in der Datei gilt weiterhin zuerst; unbekannte Namen bleiben Ortszeit.
 */
export function registerSystemTimezones(text: string): void {
  // Lange Zeilen sind umbrochen, auch mitten im Namen der Zone.
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const names = new Set(
    [...unfolded.matchAll(/;TZID=(?:"([^"\r\n]+)"|([^":;,\r\n]+))/gi)].map(
      ([, quoted, plain]) => (quoted ?? plain)!,
    ),
  );
  for (const name of names) {
    if (ICAL.TimezoneService.has(name)) continue;
    // Manche Programme stellen einen Pfad voran: „/example.org/20260101/Europe/Berlin“.
    const suffix = /[A-Z][A-Za-z]+\/[A-Za-z_]+$/.exec(name)?.[0];
    const formatter =
      formatterFor(WINDOWS_ZONES[name] ?? name) ?? (suffix ? formatterFor(suffix) : null);
    if (formatter) ICAL.TimezoneService.register(new SystemTimezone(name, formatter), name);
  }
}
