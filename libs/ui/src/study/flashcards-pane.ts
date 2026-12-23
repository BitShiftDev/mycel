import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  countCards,
  isInQuiz,
  progressOf,
  type DeckCounts,
  type QuizMode,
} from '@mycel/core/study';
import { t } from '@mycel/i18n';
import { localDay } from '../folder-page/folder-content';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { CardContent } from './card-content';
import { currentCard, missedCards, shuffled, type Quiz, type QuizCard } from './quiz';
import { StudyLibrary, type Deck, type QuizRequest } from './study-library';
import { NEW_PER_ROUND } from './study-today';

interface DeckRow {
  readonly deck: Deck;
  readonly counts: DeckCounts;
}

interface ModuleGroup {
  readonly name: string;
  readonly rows: readonly DeckRow[];
  readonly counts: DeckCounts;
}

const MODES: readonly { readonly mode: QuizMode; readonly label: string; readonly hint: string }[] =
  [
    { mode: 'due', label: t('study.modeDue'), hint: t('study.modeDueHint') },
    { mode: 'weak', label: t('study.modeWeak'), hint: t('study.modeWeakHint') },
    { mode: 'all', label: t('study.modeAll'), hint: t('study.modeAllHint') },
  ];

/** Übersicht aller Stapel und die Abfrage selbst. */
@Component({
  selector: 'my-flashcards-pane',
  imports: [CardContent],
  templateUrl: './flashcards-pane.html',
  styleUrl: './flashcards-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-flashcards', '(keydown)': 'onKey($event)' },
})
export class FlashcardsPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly library = inject(StudyLibrary);
  private readonly navigation = inject(LinkNavigation);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  protected readonly modes = MODES;
  /** `null`, bis die Dateien gelesen sind. */
  protected readonly decks = signal<readonly Deck[] | null>(null);
  protected readonly mode = signal<QuizMode>('due');
  protected readonly quiz = signal<Quiz | null>(null);
  protected readonly isRevealed = signal(false);
  /** Während eine Antwort gespeichert wird, zählt ein zweiter Tastendruck nicht. */
  private isSaving = false;

  protected readonly card = computed(() => {
    const quiz = this.quiz();
    return quiz && currentCard(quiz);
  });
  protected readonly box = computed(() => {
    const card = this.card();
    const progress = card && progressOf(this.library.progress(), card.question);
    return progress ? t('study.box', { number: progress.box }) : t('study.newCard');
  });
  protected readonly missed = computed(() => {
    const quiz = this.quiz();
    return quiz ? missedCards(quiz) : [];
  });
  protected readonly summary = computed(() => {
    const total = this.quiz()?.answered.length ?? 0;
    return t('study.summary', { count: total, known: total - this.missed().length });
  });

  protected readonly groups = computed<readonly ModuleGroup[]>(() => {
    const progress = this.library.progress();
    const today = localDay();
    const count = (decks: readonly Deck[]) =>
      countCards(
        decks.flatMap(({ cards }) => cards.map(({ question }) => question)),
        progress,
        today,
      );
    const modules = new Map<string, Deck[]>();
    for (const deck of this.decks() ?? []) {
      modules.set(deck.module, [...(modules.get(deck.module) ?? []), deck]);
    }
    return [...modules].map(([name, decks]) => ({
      name: name || t('study.noCourse'),
      rows: decks.map((deck) => ({ deck, counts: count([deck]) })),
      counts: count(decks),
    }));
  });
  protected readonly totals = computed<DeckCounts>(() => {
    const sum = (key: keyof DeckCounts) =>
      this.groups().reduce((total, { counts }) => total + counts[key], 0);
    return {
      total: sum('total'),
      due: sum('due'),
      fresh: sum('fresh'),
      weak: sum('weak'),
      known: sum('known'),
    };
  });

  constructor() {
    effect((onCleanup) => {
      this.session.treeVersion();
      this.session.metadataVersion();
      const files = this.session.vault()?.files() ?? [];
      let isCurrent = true;
      onCleanup(() => (isCurrent = false));
      void this.library.decks(files).then((decks) => isCurrent && this.decks.set(decks));
    });
    effect(() => {
      const request = this.library.request();
      if (!request || !this.decks()) return;
      untracked(() => {
        this.library.request.set(null);
        this.begin(request);
      });
    });
    // Tasten wirken gleich, ohne vorher in die Karte zu klicken.
    effect(() => {
      this.card();
      this.stage()?.nativeElement.focus({ preventScroll: true });
    });
  }

  protected countText({ total, due, fresh }: DeckCounts): string {
    return [
      t('study.cardCount', { count: total }),
      due > 0 ? t('study.due', { count: due }) : '',
      fresh > 0 ? t('study.fresh', { count: fresh }) : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  /** Wie viele Karten ein Stapel im gewählten Modus abfragt. */
  protected matching({ total, due, fresh, weak }: DeckCounts): number {
    const mode = this.mode();
    return mode === 'all' ? total : mode === 'weak' ? weak : due + fresh;
  }

  protected beginAll(): void {
    this.begin({
      paths: (this.decks() ?? []).map(({ file }) => file.path),
      mode: this.mode(),
      newLimit: NEW_PER_ROUND,
    });
  }

  protected beginDecks(rows: readonly DeckRow[]): void {
    this.begin({ paths: rows.map(({ deck }) => deck.file.path), mode: this.mode() });
  }

  protected openDeck(deck: Deck, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(deck.file.path, event);
  }

  protected reveal(): void {
    this.isRevealed.set(true);
  }

  protected async answer(isKnown: boolean): Promise<void> {
    const quiz = this.quiz();
    const card = this.card();
    if (!quiz || !card || !this.isRevealed()) return;
    await this.saving(async () => {
      const before = await this.library.answer(card.question, isKnown, localDay());
      this.quiz.set({ ...quiz, answered: [...quiz.answered, { card, isKnown, before }] });
      this.isRevealed.set(false);
    });
  }

  /** Nimmt die letzte Antwort zurück; die Karte liegt dann wieder aufgedeckt da. */
  protected async undo(): Promise<void> {
    const quiz = this.quiz();
    const last = quiz?.answered.at(-1);
    if (!quiz || !last) return;
    await this.saving(async () => {
      await this.library.save(last.card.question, last.before);
      this.quiz.set({ ...quiz, answered: quiz.answered.slice(0, -1) });
      this.isRevealed.set(true);
    });
  }

  protected repeatMissed(): void {
    this.start(this.missed());
  }

  protected finish(): void {
    this.quiz.set(null);
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.quiz() || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const isButton = (event.target as Element).closest('button, a, summary') !== null;
    const isPress = event.key === ' ' || event.key === 'Enter';
    // Auf einem Knopf lösen Leertaste und Eingabe den Knopf aus.
    if (isButton && isPress) return;
    const actions: Readonly<Record<string, () => unknown>> = {
      ' ': () => this.reveal(),
      Enter: () => this.reveal(),
      ArrowLeft: () => this.answer(false),
      ArrowRight: () => this.answer(true),
      z: () => this.undo(),
      Escape: () => this.finish(),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    void action();
  }

  private begin({ paths, mode, newLimit = Infinity }: QuizRequest): void {
    const progress = this.library.progress();
    const today = localDay();
    const wanted = new Set(paths);
    const seen = new Set<string>();
    const cards = (this.decks() ?? [])
      .filter(({ file }) => wanted.has(file.path))
      .flatMap((deck) => deck.cards.map((card): QuizCard => ({ ...card, deck })))
      .filter(({ question }) => {
        // Dieselbe Frage in zwei Stapeln hat einen gemeinsamen Lernstand, also kommt sie einmal.
        if (seen.has(question) || !isInQuiz(progressOf(progress, question), mode, today)) {
          return false;
        }
        seen.add(question);
        return true;
      });
    const isNew = ({ question }: QuizCard) => progressOf(progress, question) === null;
    // Nur bei „Alle“ ohne Grenze: Dort will man jede Karte sehen.
    const limit = mode === 'all' ? Infinity : newLimit;
    this.start([
      ...cards.filter((card) => !isNew(card)),
      ...shuffled(cards.filter(isNew)).slice(0, limit),
    ]);
  }

  private start(cards: readonly QuizCard[]): void {
    this.isRevealed.set(false);
    this.quiz.set(cards.length > 0 ? { cards: shuffled(cards), answered: [] } : null);
  }

  private async saving(action: () => Promise<void>): Promise<void> {
    if (this.isSaving) return;
    this.isSaving = true;
    try {
      await action();
    } catch (error) {
      const document = this.session.workbench()?.document;
      if (document) showError(document, t('study.saveFailed'), error);
    } finally {
      this.isSaving = false;
    }
  }
}
