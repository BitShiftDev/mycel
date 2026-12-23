import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import type { VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import { longDay } from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { CalendarChip, type EntryClick } from './calendar-chip';
import type { AgendaEntry } from './calendar-content';
import { limitBars, monthWeeks, placeBars, weekdayName } from './calendar-grid';

/** So viele Termine stehen höchstens untereinander an einem Tag. */
const LANES = 4;

/** Ein Klick auf eine freie Stelle; `minute` seit Mitternacht, wenn die Ansicht Uhrzeiten hat. */
export interface DayClick {
  readonly day: string;
  readonly minute: number | null;
}

export interface NoteClick {
  readonly file: VaultFile;
  readonly event: MouseEvent;
}

/** Ein Monat in ganzen Wochen, mehrtägige Termine als durchgehende Balken. */
@Component({
  selector: 'my-calendar-month',
  imports: [CalendarChip, Icon],
  templateUrl: './calendar-month.html',
  styleUrl: './calendar-month.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar-month' },
})
export class CalendarMonth {
  protected readonly t = t;
  /** Irgendein Tag des Monats. */
  readonly day = input.required<string>();
  readonly today = input.required<string>();
  readonly entries = input.required<readonly AgendaEntry[]>();
  readonly dailyNotes = input.required<ReadonlyMap<string, VaultFile>>();
  readonly openEntry = input<string | null>(null);
  readonly entryClick = output<EntryClick>();
  readonly dayClick = output<DayClick>();
  readonly noteClick = output<NoteClick>();
  /** „2 weitere“: Die Woche zeigt alle. */
  readonly moreClick = output<string>();

  protected readonly weeks = computed(() => {
    const month = this.day().slice(0, 7);
    const today = this.today();
    const notes = this.dailyNotes();
    return monthWeeks(this.day()).map((days) => {
      const { shown, more } = limitBars(placeBars(this.entries(), days), LANES);
      return {
        key: days[0]!,
        bars: shown,
        days: days.map((day, index) => ({
          day,
          number: Number(day.slice(8)),
          name: longDay(day),
          isToday: day === today,
          isOutside: !day.startsWith(month),
          note: notes.get(day) ?? null,
          more: more[index]! > 0 ? t('calendar.more', { count: more[index]! }) : '',
        })),
      };
    });
  });
  protected readonly weekdays = computed(() =>
    this.weeks()[0]!.days.map(({ day }) => weekdayName(day)),
  );
  protected readonly lanes = LANES;
}
