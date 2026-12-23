import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { getLinkpath } from '@mycel/api-v2';
import type { Vault } from '@mycel/core';
import { countCards, isStudyPlanPath, isStudyTask } from '@mycel/core/study';
import { counted, daysBetween, shortDay } from '../folder-page/folder-content';
import { taskText, type TaskPlace } from '../folder-page/open-tasks';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { TodayActions } from '../today/today-actions';
import { openFlashcards } from './open-flashcards';
import { StudyLibrary, type Deck, type PlannedUnit } from './study-library';
import { unitParts, type UnitPart } from './unit-text';

/** Neue Karten je Runde, wenn alle Fächer zusammen drankommen. */
export const NEW_PER_ROUND = 20;

interface UnitRow {
  readonly key: string;
  readonly unit: PlannedUnit;
  readonly text: string;
  readonly meta: string;
  readonly parts: readonly UnitPart[];
  /** Karteikarten, auf die die Einheit verweist. */
  readonly decks: readonly string[];
}

/** „70 min“, ab einer Stunde und einer halben „1 h 45 min“. */
export function duration(minutes: number): string {
  if (minutes < 90) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest === 0 ? '' : ` ${rest} min`}`;
}

/** Offene Aufgaben ohne die Einheiten der Lernpläne; die stehen schon unter „Heute lernen“. */
export async function withoutStudyUnits(
  vault: Vault,
  places: readonly TaskPlace[],
): Promise<TaskPlace[]> {
  const isKept = await Promise.all(
    places.map(async ({ file, from, to }) => {
      if (!isStudyPlanPath(file.path)) return true;
      const text = await vault.cachedRead(file).catch(() => '');
      return !isStudyTask(taskText(text.slice(from, to)));
    }),
  );
  return places.filter((_, index) => isKept[index]);
}

/**
 * „Heute lernen“ auf der Startansicht: was die Lernpläne für heute vorsehen und welche Karteikarten
 * dran sind. Ohne Lernplan und ohne Karteikarten bleibt der Abschnitt weg.
 */
@Component({
  selector: 'my-study-today',
  imports: [NgTemplateOutlet],
  templateUrl: './study-today.html',
  styleUrl: './study-today.css',
  encapsulation: ViewEncapsulation.None,
})
export class StudyToday {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly actions = inject(TodayActions);
  private readonly library = inject(StudyLibrary);
  private readonly injector = inject(Injector);

  readonly today = input.required<string>();

  private readonly units = signal<readonly PlannedUnit[]>([]);
  private readonly decks = signal<readonly Deck[]>([]);

  protected readonly isShown = computed(() => this.units().length > 0 || this.decks().length > 0);
  protected readonly todayRows = computed(() =>
    this.rows(this.units().filter(({ day }) => day === this.today())),
  );
  protected readonly overdue = computed(() =>
    this.rows(
      this.units()
        .filter(({ day, isDone }) => !isDone && day < this.today())
        .sort((a, b) => a.day.localeCompare(b.day)),
    ),
  );
  protected readonly overdueLabel = computed(() => {
    const [first] = this.overdue();
    if (!first) return '';
    const count = counted(this.overdue().length, 'frühere Einheit ist', 'frühere Einheiten sind');
    const day = shortDay(first.unit.day, this.today());
    return this.overdue().length === 1
      ? `${count} noch offen, vom ${day}`
      : `${count} noch offen, die älteste vom ${day}`;
  });
  /** Was noch offen ist, zusammengezählt. */
  protected readonly remaining = computed(() => {
    const minutes = this.todayRows().reduce(
      (sum, { unit }) => sum + (unit.isDone ? 0 : (unit.minutes ?? 0)),
      0,
    );
    return minutes === 0 ? '' : `noch ${duration(minutes)}`;
  });
  /** Ersatz an einem freien Tag. */
  protected readonly emptyText = computed(() => {
    if (this.units().length === 0) return '';
    const today = this.today();
    const [next] = this.units()
      .filter(({ day, isDone }) => !isDone && day > today)
      .sort((a, b) => a.day.localeCompare(b.day));
    if (!next) return 'Heute steht nichts im Lernplan, danach auch nicht mehr.';
    const when =
      daysBetween(today, next.day) === 1
        ? 'morgen'
        : `am ${shortDay(next.day, today, { weekday: true })}`;
    const length = next.minutes === null ? '' : `, ${duration(next.minutes)}`;
    return `Heute steht nichts im Lernplan. Weiter geht es ${when} mit ${next.module}${length}.`;
  });

  protected readonly cards = computed(() => {
    const questions = this.decks().flatMap((deck) => deck.cards.map(({ question }) => question));
    const { due, fresh } = countCards(questions, this.library.progress(), this.today());
    if (due === 0 && fresh === 0)
      return { text: 'Alle Karteikarten sind wiederholt.', open: false };
    const parts = [
      due > 0 ? counted(due, 'Karte ist fällig', 'Karten sind fällig') : '',
      fresh > 0 ? `${fresh.toLocaleString('de')} noch nie abgefragt` : '',
    ];
    return { text: parts.filter(Boolean).join(', '), open: true };
  });
  protected readonly hasDecks = computed(() => this.decks().length > 0);

  constructor() {
    effect((onCleanup) => {
      this.session.treeVersion();
      // Eine abgehakte Einheit ändert nur die Notiz, nicht den Dateibaum.
      this.session.metadataVersion();
      // Auch ausgeblendete Dateien: Stapel als CSV zeigt der Dateibaum anfangs nicht.
      const files = this.session.vault()?.files() ?? [];
      let isCurrent = true;
      onCleanup(() => (isCurrent = false));
      void Promise.all([this.library.units(files), this.library.decks(files)]).then(
        ([units, decks]) => {
          if (!isCurrent) return;
          this.units.set(units);
          this.decks.set(decks);
        },
      );
    });
  }

  protected async complete({ unit, text }: UnitRow, box: HTMLInputElement): Promise<void> {
    const { file, from, to } = unit;
    if (!(await this.actions.completeTask({ file, from, to, text }))) box.checked = false;
  }

  protected openUnit({ unit }: UnitRow, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.navigation.revealRange(unit.file.path, unit.from, unit.to, event, { follow: true });
  }

  protected openLink({ unit }: UnitRow, link: string, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.openLinktext(link, unit.file.path, event);
  }

  protected quiz(paths: readonly string[]): void {
    void openFlashcards(this.injector, { paths, mode: 'all' });
  }

  protected quizDue(): void {
    const paths = this.decks().map(({ file }) => file.path);
    void openFlashcards(this.injector, { paths, mode: 'due', newLimit: NEW_PER_ROUND });
  }

  protected showDecks(): void {
    void openFlashcards(this.injector);
  }

  private rows(units: readonly PlannedUnit[]): UnitRow[] {
    const metadataCache = this.session.metadataCache();
    const known = new Map(this.decks().map(({ file }) => [file.path, file]));
    return units.map((unit) => {
      const parts = unitParts(unit.content);
      const decks = parts.flatMap(({ link }) => {
        const target =
          link && metadataCache?.getFirstLinkpathDest(getLinkpath(link), unit.file.path);
        return target && known.has(target.path) ? [target.path] : [];
      });
      return {
        key: `${unit.file.path}|${unit.from}`,
        unit,
        parts,
        decks: [...new Set(decks)],
        text: taskText(unit.source),
        meta: [
          unit.day === this.today() ? '' : shortDay(unit.day, this.today(), { weekday: true }),
          unit.minutes === null ? '' : duration(unit.minutes),
          unit.detail,
        ]
          .filter(Boolean)
          .join(', '),
      };
    });
  }
}
