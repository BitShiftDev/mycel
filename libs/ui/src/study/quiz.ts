import type { CardProgress, Flashcard } from '@mycel/core/study';
import type { Deck } from './study-library';

export interface QuizCard extends Flashcard {
  readonly deck: Deck;
}

interface Answered {
  readonly card: QuizCard;
  readonly isKnown: boolean;
  readonly before: CardProgress | null;
}

/** Eine Runde: welche Karten noch kommen und was schon beantwortet ist. Unveränderlich. */
export interface Quiz {
  readonly cards: readonly QuizCard[];
  readonly answered: readonly Answered[];
}

export function currentCard({ cards, answered }: Quiz): QuizCard | null {
  return cards[answered.length] ?? null;
}

export function missedCards({ answered }: Quiz): QuizCard[] {
  return answered.filter(({ isKnown }) => !isKnown).map(({ card }) => card);
}

/** Zufällige Reihenfolge (Fisher-Yates), damit man sich nicht die Abfolge merkt. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
