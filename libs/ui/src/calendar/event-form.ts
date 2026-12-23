import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { EventDraft } from '@mycel/core/calendar';
import { t } from '@mycel/i18n';
import { draftProblem, finishedDraft, newDraft, repeats, withMovedEnd } from './event-draft';

/**
 * Das Formular für einen Termin; Speichern übernimmt, wer es zeigt. Ohne `@angular/forms`: Das brächte
 * einige Kilobyte ins Startbundle, das an seiner Grenze liegt.
 */
@Component({
  selector: 'my-event-form',
  templateUrl: './event-form.html',
  styleUrl: './event-form.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-event-form' },
})
export class EventForm {
  protected readonly t = t;
  readonly draft = input.required<EventDraft>();
  readonly heading = input.required<string>();
  /** Ein einzelner Tag einer Serie wiederholt sich nicht selbst. */
  readonly canRepeat = input(true);
  readonly isBusy = input(false);
  readonly saved = output<EventDraft>();
  readonly cancelled = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  protected readonly model = linkedSignal(() => this.draft());
  protected readonly keepsRule = computed(() => this.draft().repeat === 'keep');
  protected readonly canEnd = computed(() => this.canRepeat() && repeats(this.model()));
  /** Erst nach einem Versuch zu speichern, nicht schon beim Tippen. */
  private readonly hasTried = signal(false);
  protected readonly problem = computed(() => (this.hasTried() ? draftProblem(this.model()) : ''));
  /** Der Beginn vor der letzten Änderung. */
  private readonly lastStart = linkedSignal(() => this.draft());

  constructor() {
    // Auch wenn das offene Formular einen anderen Termin bekommt.
    afterRenderEffect(() => {
      this.draft();
      this.titleInput().nativeElement.focus({ preventScroll: true });
      this.host.scrollIntoView?.({ block: 'nearest' });
    });
  }

  /** Legt den Termin auf einen anderen Tag und lässt stehen, was schon eingetragen ist. */
  moveTo(startDay: string, startTime: string | null): void {
    this.model.update((draft) => ({
      ...draft,
      startDay,
      startTime: startTime ?? draft.startTime,
    }));
    this.moveEnd();
    this.host.scrollIntoView?.({ block: 'nearest' });
  }

  protected moveEnd(): void {
    const before = this.lastStart();
    const { startDay, startTime } = this.model();
    // Beim Tippen ist ein Datum zwischendurch leer.
    if (!startDay || (!startTime && !this.model().allDay)) return;
    this.model.update((draft) => withMovedEnd(before, draft));
    this.lastStart.set(this.model());
  }

  protected set(field: Exclude<keyof EventDraft, 'allDay'>, { target }: Event): void {
    const { value } = target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    this.model.update((draft) => ({ ...draft, [field]: value }));
  }

  protected setAllDay(allDay: boolean): void {
    // Ein ganztägiger Termin hat keine Uhrzeit, von der aus es weitergehen könnte.
    const { startTime, endTime } = this.model().startTime
      ? this.model()
      : newDraft(new Date(2000, 0, 1, 8));
    this.model.update((draft) => ({ ...draft, allDay, startTime, endTime }));
    this.lastStart.set(this.model());
  }

  protected save(event: Event): void {
    event.preventDefault();
    this.hasTried.set(true);
    if (!this.isBusy() && draftProblem(this.model()) === '') {
      this.saved.emit(finishedDraft(this.model()));
    }
  }
}
