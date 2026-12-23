import { NgTemplateOutlet } from '@angular/common';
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
import {
  isCompleteRule,
  matchesRule,
  readSubject,
  subjectDecider,
  type AssignedKind,
  type RuleScope,
  type SubjectAssignment,
  type SubjectRule,
} from '@mycel/core/calendar';
import { t } from '@mycel/i18n';
import { ActiveDesign } from '../appearance/active-design';
import { localDay, longDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { KIND_NAMES } from './calendar-content';
import { SubjectCalendar, type Subject, type SubjectFolders } from './subject-calendar';

/** Auswahl für Termine, die zu keinem Fach gehören; kein Ordner heißt so. */
const NO_SUBJECT = '\0';
/** So viele Titel stehen zuerst da; ein privater Kalender kann Hunderte haben. */
const ROWS_AT_FIRST = 8;

const KINDS = Object.entries(KIND_NAMES).map(([id, label]) => ({ id: id as AssignedKind, label }));
const SCOPES: readonly { readonly id: RuleScope; readonly label: string }[] = [
  { id: 'title', label: t('subjects.titleContains') },
  { id: 'anywhere', label: t('subjects.anywhereContains') },
  { id: 'every', label: t('subjects.everyEvent') },
];

/** Was in einer Zeile gewählt ist; leer heißt: nichts festlegen. */
interface Choice {
  /** Pfad des Ordners, {@link NO_SUBJECT} oder leer. */
  readonly folder: string;
  readonly kind: AssignedKind | '';
}

interface SubjectRow extends Choice {
  readonly key: string;
  readonly title: string;
  /** „11 Vorlesungen, Klausur am 12. Januar 2027“. */
  readonly summary: string;
  /** Was ohne eigene Wahl gilt. */
  readonly folderHint: string;
  readonly kindHint: string;
}

/** Eine Regel, während sie bearbeitet wird. */
interface RuleDraft extends Choice {
  readonly id: number;
  /** Pfad des Kalenders; leer für alle. */
  readonly calendar: string;
  readonly where: RuleScope;
  readonly text: string;
}

/**
 * Fragt, zu welchem Ordner Termine gehören und ob sie Vorlesung, Klausur oder Abgabe sind. Von selbst
 * fragt Mycel nur nach Fächern, die noch Termine haben und deren Name einem Ordner ähnelt. Nach dem
 * Hinzufügen eines Kalenders und auf Wunsch zeigt das Formular alles, dazu eigene Regeln für
 * Kalender, deren Titel jede Woche anders lauten.
 */
@Component({
  selector: 'my-subject-form',
  imports: [NgTemplateOutlet],
  templateUrl: './subject-form.html',
  styleUrl: './subject-form.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-subject-form' },
})
export class SubjectForm {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly calendar = inject(SubjectCalendar);
  private readonly design = inject(ActiveDesign);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly noSubject = NO_SUBJECT;
  protected readonly kinds = KINDS;
  protected readonly scopes = SCOPES;
  private readonly found = signal<readonly Subject[]>([]);
  protected readonly folders = signal<SubjectFolders>({ modules: [], others: [] });
  private readonly choices = signal<ReadonlyMap<string, Partial<Choice>>>(new Map());
  /** Bearbeitete Regeln; `null`, solange die gespeicherten gelten. */
  private readonly edited = signal<readonly RuleDraft[] | null>(null);
  /** Wie viele Regeln neu dazukamen; neue zählen als Kennung abwärts. */
  private readonly added = signal(0);
  protected readonly showsAll = signal(false);
  protected readonly isSaving = signal(false);

  /** Die Frage; eine nach neuen Kalendern entfällt, wenn darin nichts mehr offen ist. */
  protected readonly question = computed(() => {
    const asked = this.calendar.asked();
    if (asked?.scope !== 'new') return asked;
    return this.shown().length > 0 || this.edited() ? asked : null;
  });
  /** Ob das Formular alles zeigt statt nur der naheliegenden Fächer oder eines Termins. */
  protected readonly isFull = computed(() => {
    const scope = this.question()?.scope;
    return scope === 'all' || scope === 'new';
  });

  protected readonly drafts = computed(() => this.edited() ?? this.calendar.rules().map(toDraft));
  private readonly rules = computed(() => this.drafts().map(toRule));
  private readonly decideByRules = computed(() =>
    subjectDecider([], this.rules().filter(isCompleteRule)),
  );
  /** Nach den gespeicherten Regeln, damit beim Bearbeiten keine Zeile verschwindet. */
  private readonly decideByStored = computed(() => subjectDecider([], this.calendar.rules()));
  protected readonly ruleRows = computed(() => {
    const events = this.found().flatMap((subject) => subject.events);
    return this.drafts().map((draft) => {
      const rule = toRule(draft);
      const hits = events.filter((event) => matchesRule(rule, event));
      return { ...draft, hint: ruleHint(rule, hits), isComplete: isCompleteRule(rule) };
    });
  });
  /** Kalender zur Auswahl in Regeln, auch solche, deren Datei fehlt. */
  protected readonly calendars = computed(() => {
    const paths = new Set([
      ...this.found().flatMap(({ events }) => events.map(({ calendar }) => calendar)),
      ...this.drafts().flatMap(({ calendar }) => (calendar ? [calendar] : [])),
    ]);
    return [...paths].map((path) => ({ path, name: nameOf(path).replace(/\.ics$/i, '') }));
  });

  /** Fächer, nach denen gefragt wird. */
  private readonly shown = computed<readonly Subject[]>(() => {
    const asked = this.calendar.asked();
    const named = this.found().filter(({ key }) => key !== '');
    const isIn = ({ events }: Subject, calendars: readonly string[]) =>
      events.some(({ calendar }) => calendars.includes(calendar));
    switch (asked?.scope) {
      case 'event':
        return named.filter(({ key }) => key === asked.key);
      case 'all': {
        const { calendar } = asked;
        return likelyFirst(named.filter((each) => calendar === null || isIn(each, [calendar])));
      }
      case 'new':
        return likelyFirst(
          named.filter((each) => this.isOpen(each) && isIn(each, asked.calendars)),
        );
    }
    return [];
  });
  /** Naheliegende Fächer, nach denen Mycel von selbst fragt. */
  private readonly likely = computed(() => {
    const postponed = this.calendar.postponed();
    return this.found().filter(
      (each) => each.isLikely && !postponed.has(each.key) && this.isOpen(each),
    );
  });
  private readonly allRows = computed(() =>
    (this.question() ? this.shown() : this.likely()).map((subject) => this.rowOf(subject)),
  );
  protected readonly rows = computed(() =>
    this.showsAll() ? this.allRows() : this.allRows().slice(0, ROWS_AT_FIRST),
  );
  protected readonly hiddenCount = computed(() => this.allRows().length - this.rows().length);

  protected readonly isOpenForm = computed(() => this.isFull() || this.rows().length > 0);
  protected readonly canSave = computed(() => {
    if (this.isSaving()) return false;
    if (!this.isFull() && !this.question()) return this.rows().some(({ folder }) => folder !== '');
    return this.ruleRows().every(({ isComplete }) => isComplete);
  });

  constructor() {
    effect((onCleanup) => {
      this.calendar.version();
      // „Heute“ und Ordnerseiten gibt es nur in der neuen Oberfläche.
      if (!this.design.isNew()) {
        this.found.set([]);
        this.calendar.asked.set(null);
        return;
      }
      let current = true;
      onCleanup(() => (current = false));
      void this.load(() => current);
    });
    inject(DestroyRef).onDestroy(() => this.calendar.asked.set(null));
    afterRenderEffect(() => {
      if (this.question() === null || !untracked(this.isOpenForm)) return;
      this.host.scrollIntoView?.({ block: 'nearest' });
      this.host.querySelector('select')?.focus({ preventScroll: true });
    });
    afterRenderEffect(() => {
      if (this.added() === 0) return;
      const rule = this.host.querySelector('fieldset:last-of-type');
      rule?.querySelector('input')?.focus();
    });
  }

  protected choose(key: string, choice: Partial<Choice>): void {
    this.choices.update((choices) => new Map(choices).set(key, { ...choices.get(key), ...choice }));
  }

  /** Legt eine Regel an; aus einem Termin heraus mit dessen Titel. */
  protected addRule(): void {
    const asked = this.calendar.asked();
    const calendar =
      asked?.scope === 'new' ? asked.calendars[0] : asked?.scope === 'all' ? asked.calendar : null;
    const text = asked?.scope === 'event' ? (this.rows()[0]?.title ?? '') : '';
    this.added.update((count) => count + 1);
    this.edited.set([
      ...this.drafts(),
      { id: -this.added(), calendar: calendar ?? '', where: 'title', text, folder: '', kind: '' },
    ]);
    if (!this.isFull()) this.showEverything();
  }

  protected changeRule(id: number, change: Partial<RuleDraft>): void {
    this.edited.set(
      this.drafts().map((draft) => (draft.id === id ? { ...draft, ...change } : draft)),
    );
  }

  protected removeRule(id: number): void {
    this.edited.set(this.drafts().filter((draft) => draft.id !== id));
  }

  protected showEverything(): void {
    this.calendar.asked.set({ scope: 'all', calendar: null });
  }

  protected close(): void {
    // Was offen blieb, kommt nicht sofort wieder.
    if (this.question()?.scope !== 'event') {
      const keys = [...this.rows(), ...this.likely()].map(({ key }) => key);
      this.calendar.postponed.update((before) => new Set([...before, ...keys]));
    }
    this.calendar.asked.set(null);
    this.choices.set(new Map());
    this.edited.set(null);
    this.showsAll.set(false);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const document = this.session.workbench()?.document;
    if (!document || !this.canSave()) return;
    const isSimple = this.question() === null;
    const chosen = this.rows().filter(({ folder }) => !isSimple || folder !== '');
    this.isSaving.set(true);
    try {
      const assignments = chosen.map(({ title, ...choice }): SubjectAssignment => ({
        title,
        ...outcomeOf(choice),
      }));
      await this.calendar.assign(assignments, this.edited() ? this.rules() : undefined);
      const count = chosen.filter(({ folder }) => folder && folder !== NO_SUBJECT).length;
      showNotice(
        document,
        isSimple && count > 0 ? t('subjects.assigned', { count }) : t('subjects.saved'),
      );
      this.close();
    } catch (error) {
      showError(document, t('subjects.saveFailed'), error);
    } finally {
      this.isSaving.set(false);
    }
  }

  /** Ob es kommende Termine gibt, über deren Ordner weder Titel noch Regel entscheidet. */
  private isOpen({ assignment, events }: Subject): boolean {
    if (assignment?.folder !== undefined) return false;
    const decide = this.decideByStored();
    const now = Date.now();
    return events.some((event) => event.end >= now && decide(event).folder === undefined);
  }

  private rowOf(subject: Subject): SubjectRow {
    const { key, title, events, assignment, suggestion } = subject;
    const decisions = events.map(this.decideByRules());
    const ruled = [...new Set(decisions.map(({ folder }) => folder))];
    const isRuled = ruled.some((folder) => folder !== undefined);
    const chosen = this.choices().get(key);
    const stored = toChoice(assignment ?? {});
    return {
      key,
      title,
      summary: summaryOf(subject),
      folder: chosen?.folder ?? (stored.folder || (isRuled ? '' : (suggestion ?? ''))),
      kind: chosen?.kind ?? stored.kind,
      folderHint: !isRuled
        ? t('subjects.notAssigned')
        : ruled.length > 1
          ? t('subjects.byRuleVaries')
          : t('subjects.byRuleNamed', { name: ruled[0] ? nameOf(ruled[0]) : t('subjects.none') }),
      kindHint: kindHint(
        decisions.map(({ kind }) => kind),
        events.map((event) => readSubject(event).kind),
      ),
    };
  }

  private async load(isCurrent: () => boolean): Promise<void> {
    const { subjects, folders } = await this.calendar.subjects();
    if (!isCurrent()) return;
    this.folders.set(folders);
    this.found.set(subjects);
  }
}

function toChoice({ folder, kind }: Pick<SubjectAssignment, 'folder' | 'kind'>): Choice {
  return { folder: folder === null ? NO_SUBJECT : (folder ?? ''), kind: kind ?? '' };
}

function outcomeOf({ folder, kind }: Choice): Pick<SubjectAssignment, 'folder' | 'kind'> {
  return {
    ...(folder === '' ? {} : { folder: folder === NO_SUBJECT ? null : folder }),
    ...(kind === '' ? {} : { kind }),
  };
}

function toDraft(rule: SubjectRule, id: number): RuleDraft {
  const { calendar, where, text } = rule;
  return { id, calendar: calendar ?? '', where, text, ...toChoice(rule) };
}

function toRule({ calendar, where, text, folder, kind }: RuleDraft): SubjectRule {
  return {
    calendar: calendar === '' ? null : calendar,
    where,
    text: where === 'every' ? '' : text.trim(),
    ...outcomeOf({ folder, kind }),
  };
}

/** Was am ehesten ein Fach ist, zuerst; sonst bleibt die Reihenfolge der nächsten Termine. */
function likelyFirst(subjects: readonly Subject[]): Subject[] {
  const isLikely = ({ isLikely, assignment }: Subject) => isLikely || !!assignment?.folder;
  return [...subjects].sort((a, b) => Number(isLikely(b)) - Number(isLikely(a)));
}

/** „Passt auf 12 Termine, etwa „BIO-204 Woche 3“.“, oder was der Regel noch fehlt. */
function ruleHint(rule: SubjectRule, hits: readonly { readonly title: string }[]): string {
  if (rule.where !== 'every' && rule.text === '') return t('subjects.needsText');
  const count = hits.length;
  const example = hits[0]?.title;
  const found =
    count === 0
      ? t('subjects.matchesNone')
      : example
        ? t('subjects.matchesLike', { count, example })
        : t('subjects.matches', { count });
  return isCompleteRule(rule) ? found : t('subjects.needsOutcome', { found });
}

/** Welche Art ohne eigene Wahl gilt; sind es mehrere, nennt sie schon die Zusammenfassung. */
function kindHint(decided: readonly AssignedKind[], read: readonly AssignedKind[]): string {
  const isAutomatic = decided.every((kind, index) => kind === read[index]);
  const [kind, ...more] = new Set(decided);
  if (!kind || more.length > 0) return t(isAutomatic ? 'subjects.automatic' : 'subjects.byRule');
  const name = KIND_NAMES[kind];
  return t(isAutomatic ? 'subjects.automaticNamed' : 'subjects.byRuleNamed', { name });
}

function summaryOf(subject: Subject): string {
  const { events, assignment, isLikely } = subject;
  const today = localDay();
  const next = (days: readonly string[]) => days.find((day) => day >= today) ?? days.at(-1);
  const { lessons, exams, submissions } = subject.dates;
  const [exam, submission] = [exams, submissions].map((list) => next(list.map(({ day }) => day)));
  const parts = [
    lessons.length > 0 ? t('subjects.lectures', { count: lessons.length }) : '',
    exam ? t('subjects.examOn', { date: longDay(exam) }) : '',
    submission ? t('subjects.submissionOn', { date: longDay(submission) }) : '',
  ].filter(Boolean);
  // Ein Zahnarzttermin soll nicht als Vorlesung dastehen, bevor ihn jemand dazu macht.
  if ((isLikely || assignment?.folder) && parts.length > 0) return parts.join(', ');
  const days = events.map(({ startDay }) => startDay).sort();
  const day = next(days);
  const count = t('subjects.events', { count: events.length });
  if (day === undefined) return count;
  const key = day >= today ? 'subjects.nextOn' : 'subjects.lastOn';
  return t(key, { events: count, date: longDay(day) });
}

function nameOf(path: string): string {
  return path.split('/').at(-1) ?? path;
}
