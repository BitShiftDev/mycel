import { computed, effect, inject, Service, signal } from '@angular/core';
import { isConflictCopy, VaultFolder, type VaultFile } from '@mycel/core';
import {
  answerCard,
  cardKey,
  deckPaths,
  isStudyPlanPath,
  parseDeck,
  parseStudyPlan,
  progressFromJson,
  progressOf,
  type CardProgress,
  type Flashcard,
  type QuizMode,
  type StudyUnit,
} from '@mycel/core/study';
import { textComparer } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';

/** Der Lernstand steht in `.mycel/flashcards.json`, je Frage ein Eintrag. */
const PROGRESS_ID = 'flashcards';

/** Ordner, die in jedem Fach gleich heißen und deshalb kein Fach benennen. */
const GENERIC_FOLDER =
  /^(?:_?archiv|klausur(?:vorbereitung)?|lernen|lern(?:material|plan|pläne)|karteikarten|archive|exams?(?: prep(?:aration)?)?|study(?: (?:material|plan)s?)?|flashcards)$/i;

/** Eine Datei mit Karteikarten. */
export interface Deck {
  readonly file: VaultFile;
  /** „Termin 01 – Grundlagen“, ohne „Karteikarten“ oder „Flashcards“ und den Namen des Fachs. */
  readonly name: string;
  readonly module: string;
  readonly cards: readonly Flashcard[];
}

export interface PlannedUnit extends StudyUnit {
  readonly file: VaultFile;
  readonly module: string;
}

/** Was die Karteikarten-Ansicht als Nächstes abfragen soll. */
export interface QuizRequest {
  readonly paths: readonly string[];
  readonly mode: QuizMode;
  /** So viele neue Karten höchstens; ohne Angabe alle. */
  readonly newLimit?: number;
}

/** Name des Fachs: der nächste Ordner über der Datei, der nicht in jedem Fach gleich heißt. */
export function moduleOf(file: VaultFile): string {
  let folder = file.parent;
  while (folder instanceof VaultFolder && GENERIC_FOLDER.test(folder.name)) folder = folder.parent;
  return folder && folder.path !== '/' ? folder.name : '';
}

function deckName(file: VaultFile, module: string): string {
  const name = file.basename.replace(/^(?:Karteikarten|Flashcards)[ _-]*/i, '');
  const short = module !== '' && name.startsWith(module) ? name.slice(module.length).trim() : name;
  return short || name || file.basename;
}

/** Lernpläne und Karteikarten des Vaults samt Lernstand. */
@Service()
export class StudyLibrary {
  private readonly session = inject(VaultSession);
  private readonly progressVersion = signal(0);
  /** Von anderen Stellen gestartete Runde; die Karteikarten-Ansicht holt sie ab. */
  readonly request = signal<QuizRequest | null>(null);

  readonly progress = computed(() => {
    this.progressVersion();
    return progressFromJson(this.session.workbench()?.config.pluginOptions(PROGRESS_ID) ?? {});
  });

  constructor() {
    effect((onCleanup) => {
      const stop = this.session
        .workbench()
        ?.config.onPluginOptions(
          (id) => id === PROGRESS_ID && this.progressVersion.update((count) => count + 1),
        );
      onCleanup(() => stop?.());
    });
  }

  /** Alle Karteikarten-Dateien mit mindestens einer Karte, nach Fach und Name. */
  async decks(files: readonly VaultFile[]): Promise<Deck[]> {
    const vault = this.session.vault();
    if (!vault) return [];
    const wanted = new Set(
      deckPaths(files.map(({ path }) => path).filter((path) => !isConflictCopy({ path }))),
    );
    const decks = await Promise.all(
      files
        .filter(({ path }) => wanted.has(path))
        .map(async (file): Promise<Deck> => {
          const module = moduleOf(file);
          const text = await vault.cachedRead(file).catch(() => '');
          return { file, module, name: deckName(file, module), cards: parseDeck(file.path, text) };
        }),
    );
    const compare = textComparer();
    return decks
      .filter(({ cards }) => cards.length > 0)
      .sort((a, b) => compare(a.module, b.module) || compare(a.name, b.name));
  }

  /** Alle datierten Einheiten aus den Lernplänen. */
  async units(files: readonly VaultFile[]): Promise<PlannedUnit[]> {
    const vault = this.session.vault();
    if (!vault) return [];
    const plans = await Promise.all(
      files
        .filter((file) => isStudyPlanPath(file.path) && !isConflictCopy(file))
        .map(async (file) => {
          const text = await vault.cachedRead(file).catch(() => '');
          const module = moduleOf(file) || file.basename;
          return parseStudyPlan(text).map((unit) => ({ ...unit, file, module }));
        }),
    );
    return plans.flat();
  }

  /** Hält eine Antwort fest und liefert den Stand davor, zum Zurücknehmen. */
  async answer(question: string, isKnown: boolean, today: string): Promise<CardProgress | null> {
    const before = progressOf(this.progress(), question);
    await this.save(question, answerCard(before, isKnown, today));
    return before;
  }

  async save(question: string, progress: CardProgress | null): Promise<void> {
    await this.session
      .workbench()
      ?.config.updatePluginOptions(PROGRESS_ID, { [cardKey(question)]: progress ?? undefined });
  }
}
