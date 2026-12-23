import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';
import { formatTime, t } from '@mycel/i18n';
import { fullTimeText, leadText, titleText, type AgendaEntry } from './calendar-content';

/** Ein Klick auf einen Termin, mit dem Knopf, neben dem seine Einzelheiten stehen sollen. */
export interface EntryClick {
  readonly entry: AgendaEntry;
  readonly source: HTMLElement;
}

/** Ein Termin in der Monats- und Wochenansicht: ein Knopf mit Uhrzeit und Titel. */
@Component({
  selector: 'button[myCalendarChip]',
  template: `
    @if (lead()) {
      <span class="mycel-calendar-chip-time">{{ lead() }}</span>
    }
    <span class="mycel-calendar-chip-title">{{ title() }}</span>
    @if (size() !== 'line' && entry().occurrence.location) {
      <span class="mycel-calendar-chip-place">{{ entry().occurrence.location }}</span>
    }
  `,
  styleUrl: './calendar-chip.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    type: 'button',
    class: 'mycel-calendar-chip',
    'aria-haspopup': 'dialog',
    '[class.mod-lesson]': "entry().note?.kind === 'lesson'",
    '[class.mod-exam]': "entry().note?.kind === 'exam'",
    '[class.mod-block]': "size() !== 'line'",
    '[class.is-cancelled]': 'entry().occurrence.cancelled',
    '[style.--mycel-calendar-color]': 'entry().color',
    '[attr.aria-label]': 'label()',
    '(click)': 'choose()',
  },
})
export class CalendarChip {
  readonly entry = input.required<AgendaEntry>({ alias: 'myCalendarChip' });
  /** Eine Zeile, oder mit Platz darunter: dann mit Ort und, wenn es breit genug ist, dem Ende. */
  readonly size = input<'line' | 'narrow' | 'wide'>('line');
  readonly chosen = output<EntryClick>();
  private readonly source = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly title = computed(() => titleText(this.entry()));
  /** Bei ganztägigen Terminen sagt schon der Balken, wie lange sie dauern. */
  protected readonly lead = computed(() => {
    const entry = this.entry();
    const { allDay, startDay, start } = entry.occurrence;
    if (allDay && !entry.note) return '';
    return allDay || this.size() === 'wide' ? leadText(entry, startDay) : formatTime(start);
  });
  /** Der Titel passt oft nicht ganz hinein; so steht er auch im Tooltip. */
  protected readonly label = computed(() => {
    const entry = this.entry();
    const { occurrence, note } = entry;
    return [
      note ? `${leadText(entry, occurrence.startDay)} ${this.title()}` : this.title(),
      occurrence.cancelled ? t('calendar.cancelledInText') : '',
      fullTimeText(occurrence),
      occurrence.location,
    ]
      .filter(Boolean)
      .join(', ');
  });

  protected choose(): void {
    this.chosen.emit({ entry: this.entry(), source: this.source });
  }
}
