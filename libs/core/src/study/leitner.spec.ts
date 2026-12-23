import { expect, it } from 'vitest';
import { answerCard, cardKey, countCards, isInQuiz, progressFromJson, progressOf } from './leitner';

const today = '2026-12-30';

it('schiebt gewusste Karten weiter und nicht gewusste zurück', () => {
  const boxes = [answerCard(null, true, today)];
  while (boxes.length < 5) boxes.push(answerCard(boxes.at(-1)!, true, today));
  expect(boxes).toEqual([
    { box: 2, due: '2026-12-31' },
    { box: 3, due: '2027-01-02' },
    { box: 4, due: '2027-01-06' },
    { box: 5, due: '2027-01-13' },
    { box: 5, due: '2027-01-13' },
  ]);
  expect(answerCard(boxes[4]!, false, today)).toEqual({ box: 1, due: today });
});

it('wählt Karten nach Modus', () => {
  const later = { box: 2, due: '2027-01-01' };
  expect(isInQuiz(later, 'due', today)).toBe(false);
  expect(isInQuiz(later, 'weak', today)).toBe(true);
  expect(isInQuiz({ box: 3, due: today }, 'due', today)).toBe(true);
  expect(isInQuiz({ box: 3, due: today }, 'weak', today)).toBe(false);
  expect(isInQuiz(null, 'due', today)).toBe(true);
});

it('zählt neue Karten getrennt von fälligen', () => {
  const progress = { a: { box: 1, due: today }, b: { box: 5, due: '2027-01-05' } };
  expect(countCards(['a', 'b', 'constructor'], progress, today)).toEqual({
    total: 3,
    due: 1,
    fresh: 1,
    weak: 2,
    known: 1,
  });
});

it('ordnet nach der Frage und verwirft kaputte Stände', () => {
  expect(cardKey(' Was\n ist  das? ')).toBe('Was ist das?');
  const progress = progressFromJson({
    'A?': { box: 2, due: today },
    'B?': { box: 9, due: today },
    'C?': { box: 1, due: 'morgen' },
    'D?': null,
  });
  expect(progress).toEqual({ 'A?': { box: 2, due: today } });
  expect(progressOf(progress, 'A?')?.box).toBe(2);
  expect(progressOf(progress, 'toString')).toBeNull();
});
