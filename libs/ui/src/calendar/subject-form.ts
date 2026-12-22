import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import { showNotice } from '@mycel/api-v2';
import { ActiveDesign } from '../appearance/active-design';
import { counted, localDay, longDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { SubjectCalendar, type Subject, type SubjectFolders } from './subject-calendar';

/** Auswahl für Termine, die zu keinem Fach gehören; kein Ordner heißt so. */
const NO_SUBJECT = '\0';

interface SubjectRow {
  readonly key: string;
  readonly title: string;
  /** „11 Vorlesungen, Klausur am 12. Januar 2027“. */
  readonly summary: string;
  /** Pfad des Ordners, {@link NO_SUBJECT} oder leer, solange nichts gewählt ist. */
  readonly choice: string;
}

/**
 * Fragt einmal je Fach, zu welchem Ordner seine Termine gehören. Von selbst fragt Mycel nur nach
 * Fächern, die noch Termine haben und deren Name einem Ordner ähnelt; für alle anderen öffnet man
 * die Frage aus einem Termin.
 */
@Component({
  selector: 'my-subject-form',
  templateUrl: './subject-form.html',
  styleUrl: './subject-form.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-subject-form' },
})
export class SubjectForm {
  private readonly session = inject(VaultSession);
  private readonly calendar = inject(SubjectCalendar);
  private readonly design = inject(ActiveDesign);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly noSubject = NO_SUBJECT;
  private readonly found = signal<readonly Subject[]>([]);
  protected readonly folders = signal<SubjectFolders>({ modules: [], others: [] });
  /** Das eine Fach, nach dem jemand aus einem Termin heraus gefragt hat. */
  protected readonly asked = this.calendar.asked;
  private readonly choices = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly isSaving = signal(false);

  protected readonly rows = computed<readonly SubjectRow[]>(() => {
    const asked = this.asked();
    const postponed = this.calendar.postponed();
    const now = Date.now();
    return this.found()
      .filter((subject) =>
        asked === null
          ? !subject.isDecided &&
            subject.isLikely &&
            !postponed.has(subject.key) &&
            isUpcoming(subject, now)
          : subject.key === asked,
      )
      .map((subject) => ({
        key: subject.key,
        title: subject.title,
        summary: summaryOf(subject),
        choice:
          this.choices().get(subject.key) ??
          subject.folder ??
          (subject.isDecided ? NO_SUBJECT : ''),
      }));
  });
  protected readonly canSave = computed(
    () => !this.isSaving() && this.rows().some(({ choice }) => choice !== ''),
  );

  constructor() {
    effect((onCleanup) => {
      this.calendar.version();
      // „Heute“ und Ordnerseiten gibt es nur in der neuen Oberfläche.
      if (!this.design.isNew()) return this.found.set([]);
      let current = true;
      onCleanup(() => (current = false));
      void this.load(() => current);
    });
    inject(DestroyRef).onDestroy(() => this.asked.set(null));
    afterRenderEffect(() => {
      if (this.asked() === null || untracked(this.rows).length === 0) return;
      this.host.scrollIntoView?.({ block: 'nearest' });
      this.host.querySelector('select')?.focus({ preventScroll: true });
    });
  }

  protected choose(key: string, choice: string): void {
    this.choices.update((choices) => new Map(choices).set(key, choice));
  }

  protected close(): void {
    if (this.asked() === null) this.postpone();
    this.calendar.asked.set(null);
    this.choices.set(new Map());
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const document = this.session.workbench()?.document;
    const chosen = this.rows().filter(({ choice }) => choice !== '');
    if (!document || !this.canSave()) return;
    this.isSaving.set(true);
    try {
      await this.calendar.assign(
        chosen.map(({ title, choice }) => ({
          title,
          folder: choice === NO_SUBJECT ? null : choice,
        })),
      );
      const count = chosen.filter(({ choice }) => choice !== NO_SUBJECT).length;
      if (count > 0) {
        const subjects = counted(count, 'Fach', 'Fächer');
        showNotice(document, `${subjects} zugeordnet. Die Termine stehen jetzt auf „Heute“.`);
      }
      // Was offen blieb, kommt nicht sofort wieder.
      this.close();
    } catch (error) {
      showError(document, 'Die Zuordnung ließ sich nicht speichern', error);
    } finally {
      this.isSaving.set(false);
    }
  }

  private postpone(): void {
    const keys = this.rows().map(({ key }) => key);
    this.calendar.postponed.update((before) => new Set([...before, ...keys]));
  }

  private async load(isCurrent: () => boolean): Promise<void> {
    const { subjects, folders } = await this.calendar.subjects();
    if (!isCurrent()) return;
    this.folders.set(folders);
    this.found.set(subjects);
  }
}

function isUpcoming({ dates }: Subject, now: number): boolean {
  return [dates.lessons, dates.exams, dates.submissions].some((list) =>
    list.some(({ end }) => end >= now),
  );
}

function summaryOf({ dates: { lessons, exams, submissions } }: Subject): string {
  const today = localDay();
  const next = (list: typeof exams) => (list.find(({ day }) => day >= today) ?? list.at(-1))?.day;
  const [exam, submission] = [next(exams), next(submissions)];
  return [
    lessons.length > 0 ? counted(lessons.length, 'Vorlesung', 'Vorlesungen') : '',
    exam ? `Klausur am ${longDay(exam)}` : '',
    submission ? `Abgabe am ${longDay(submission)}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
