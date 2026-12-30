import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';
import { deviceKind, type VaultFile } from '@mycel/core';
import { formatDate, t } from '@mycel/i18n';
import { longDay } from '../folder-page/folder-content';
import { Icon } from '../icons/icon';
import { CalendarChip, type EntryClick } from './calendar-chip';
import type { AgendaEntry } from './calendar-content';
import {
  fillsDays,
  hoursOf,
  placeBars,
  placeBlocks,
  weekDays,
  weekdayName,
  type Block,
} from './calendar-grid';
import type { DayClick, NoteClick } from './calendar-month';

/** Ein Klick in die Woche beginnt einen Termin zur vollen oder halben Stunde. */
const STEP_MINUTES = 30;
/** Breite der Spalte mit den Uhrzeiten, wie in calendar-week.css. */
const HOURS_WIDTH = 52;
/** Bis zu dieser Dauer passt nur eine Zeile in einen Termin. */
const ONE_LINE_MINUTES = 45;

/** Eine Woche mit Uhrzeiten, Ganztägiges darüber. */
@Component({
  selector: 'my-calendar-week',
  imports: [CalendarChip, Icon],
  templateUrl: './calendar-week.html',
  styleUrl: './calendar-week.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar-hours', '[style.--hours]': 'hours().to - hours().from' },
})
export class CalendarWeek {
  protected readonly t = t;
  /** Irgendein Tag der Woche. */
  readonly day = input.required<string>();
  readonly today = input.required<string>();
  /** Die Uhrzeit in Minuten seit Mitternacht. */
  readonly minute = input.required<number>();
  readonly entries = input.required<readonly AgendaEntry[]>();
  readonly dailyNotes = input.required<ReadonlyMap<string, VaultFile>>();
  readonly openEntry = input<string | null>(null);
  readonly entryClick = output<EntryClick>();
  readonly dayClick = output<DayClick>();
  readonly noteClick = output<NoteClick>();

  protected readonly days = computed(() =>
    weekDays(this.day()).map((day) => ({
      day,
      weekday: weekdayName(day),
      number: Number(day.slice(8)),
      name: longDay(day),
      isToday: day === this.today(),
      note: this.dailyNotes().get(day) ?? null,
      blocks: placeBlocks(this.entries(), day),
    })),
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // Auf dem Handy passen drei Tage nebeneinander; der gewählte soll dabei sein.
    afterRenderEffect(() => {
      const index = weekDays(this.day()).indexOf(this.day());
      const scroller = this.host.parentElement;
      if (!scroller || deviceKind() !== 'phone') return;
      scroller.scrollLeft = (Math.max(0, index - 1) * (this.host.offsetWidth - HOURS_WIDTH)) / 7;
    });
  }

  protected readonly bars = computed(() =>
    placeBars(this.entries().filter(fillsDays), weekDays(this.day())),
  );
  protected readonly hours = computed(() => hoursOf(this.days().flatMap(({ blocks }) => blocks)));
  protected readonly hourLabels = computed(() => {
    const { from, to } = this.hours();
    return Array.from({ length: to - from }, (_, index) =>
      // „08:00“, auf Englisch nur „8 AM“: Mehr passt nicht in die Spalte.
      formatDate(Date.UTC(2000, 0, 1, from + index), {
        timeStyle: 'short',
        timeZone: 'UTC',
      }).replace(/:00(?=\s[AP]M$)/, ''),
    );
  });
  /** Wo die Linie für jetzt steht; `null` außerhalb der gezeigten Stunden. */
  protected readonly now = computed(() => {
    const { from, to } = this.hours();
    const minute = this.minute();
    return minute >= from * 60 && minute < to * 60 ? this.percent(minute - from * 60) : null;
  });

  protected top({ from }: Block): number {
    return this.percent(from - this.hours().from * 60);
  }

  protected height({ from, to }: Block): number {
    return this.percent(to - from);
  }

  protected sizeOf({ from, to, columns }: Block): 'line' | 'narrow' | 'wide' {
    if (to - from <= ONE_LINE_MINUTES) return 'line';
    return columns > 1 ? 'narrow' : 'wide';
  }

  protected clickHour(day: string, event: MouseEvent): void {
    const column = event.currentTarget as HTMLElement;
    // Ein Klick auf einen Termin gehört dem Termin.
    if (event.target !== column) return;
    const { from, to } = this.hours();
    const { top, height } = column.getBoundingClientRect();
    const share = height > 0 ? (event.clientY - top) / height : 0;
    const steps = Math.floor((Math.max(share, 0) * (to - from) * 60) / STEP_MINUTES);
    const minute = Math.min(from * 60 + steps * STEP_MINUTES, to * 60 - STEP_MINUTES);
    this.dayClick.emit({ day, minute });
  }

  private percent(minutes: number): number {
    const { from, to } = this.hours();
    return (minutes / ((to - from) * 60)) * 100;
  }
}
