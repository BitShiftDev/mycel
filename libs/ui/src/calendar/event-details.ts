import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { t } from '@mycel/i18n';
import { fullTimeText, KIND_NAMES, type AgendaEntry } from './calendar-content';

/** Wohin ein Termin aus den Notizen führt. */
export interface NoteLink {
  readonly label: string;
  readonly path: string;
  readonly isFolder: boolean;
}

/** Die Einzelheiten eines Termins: in der Liste darunter, in Woche und Monat daneben. */
@Component({
  selector: 'my-event-details',
  templateUrl: './event-details.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-calendar-details' },
})
export class EventDetails {
  protected readonly t = t;
  readonly entry = input.required<AgendaEntry>();
  readonly links = input<readonly NoteLink[]>([]);
  /** Ob sich dem Termin ein Fach zuordnen lässt. */
  readonly canAssign = input(false);
  readonly assigned = output<void>();
  readonly changed = output<MouseEvent>();
  readonly deleted = output<MouseEvent>();
  readonly linkClick = output<{ readonly link: NoteLink; readonly event: MouseEvent }>();

  protected readonly occurrence = computed(() => this.entry().occurrence);
  protected readonly time = computed(() => fullTimeText(this.occurrence()));
  protected readonly origin = computed(() => {
    const { calendar, note, subject, isReadOnly } = this.entry();
    if (!calendar) return t('calendar.fromNotes', { kind: KIND_NAMES[note?.kind ?? 'lesson'] });
    const origin = t(isReadOnly ? 'calendar.originSubscribed' : 'calendar.origin', {
      name: calendar.basename,
    });
    if (!subject) return origin;
    const name = subject.folder.split('/').at(-1)!;
    return t('calendar.inCourse', { origin, kind: KIND_NAMES[subject.kind], name });
  });
}
