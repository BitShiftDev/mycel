/** Die eingebauten Zusammenfassungen aus der öffentlichen Hilfe zu Bases (Bauplan 5, P5). */
import { BasesDate, dateDifference } from './dates';
import { uniqueValues } from './functions';
import { isEmptyValue, type BasesEnvironment, type BasesValue } from './values';

type Summary = (values: readonly BasesValue[], env: BasesEnvironment) => BasesValue;

const numbers = (values: readonly BasesValue[]) =>
  values.filter((value) => typeof value === 'number');
const dates = (values: readonly BasesValue[]) =>
  values.filter((value) => value instanceof BasesDate).sort((a, b) => a.time - b.time);

/** Rechnet über die Zahlen der Spalte; ohne Zahlen bleibt die Zelle leer. */
function overNumbers(compute: (sorted: number[]) => number): Summary {
  return (values) => {
    const sorted = numbers(values).sort((a, b) => a - b);
    return sorted.length > 0 ? compute(sorted) : null;
  };
}

const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
const mean = (list: number[]) => sum(list) / list.length;

const BUILTIN: Readonly<Record<string, Summary>> = {
  Average: overNumbers(mean),
  Min: overNumbers((list) => list[0]!),
  Max: overNumbers((list) => list.at(-1)!),
  Sum: overNumbers(sum),
  Median: overNumbers((list) => {
    const middle = Math.floor(list.length / 2);
    return list.length % 2 === 1 ? list[middle]! : (list[middle - 1]! + list[middle]!) / 2;
  }),
  Stddev: overNumbers((list) => {
    const average = mean(list);
    return Math.sqrt(mean(list.map((value) => (value - average) ** 2)));
  }),
  Range: (values, env) => {
    const found = dates(values);
    if (found.length > 0) return dateDifference(found.at(-1)!, found[0]!);
    return overNumbers((list) => list.at(-1)! - list[0]!)(values, env);
  },
  Earliest: (values) => dates(values)[0] ?? null,
  Latest: (values) => dates(values).at(-1) ?? null,
  Checked: (values) => values.filter((value) => value === true).length,
  Unchecked: (values) => values.filter((value) => value === false).length,
  Empty: (values) => values.filter(isEmptyValue).length,
  Filled: (values) => values.filter((value) => !isEmptyValue(value)).length,
  Unique: (values, env) =>
    uniqueValues(
      values.filter((value) => !isEmptyValue(value)),
      env,
    ).length,
};

const LABELS: Readonly<Record<string, string>> = {
  Average: 'Mittelwert',
  Min: 'Minimum',
  Max: 'Maximum',
  Sum: 'Summe',
  Median: 'Median',
  Stddev: 'Standardabweichung',
  Range: 'Spanne',
  Earliest: 'Frühestes',
  Latest: 'Spätestes',
  Checked: 'Angehakt',
  Unchecked: 'Nicht angehakt',
  Empty: 'Leer',
  Filled: 'Ausgefüllt',
  Unique: 'Verschiedene',
};

export function builtinSummary(name: string): Summary | null {
  return Object.hasOwn(BUILTIN, name) ? BUILTIN[name]! : null;
}

/** Deutsche Bezeichnung einer eingebauten Zusammenfassung, sonst der Name selbst. */
export function summaryLabel(name: string): string {
  return Object.hasOwn(LABELS, name) ? LABELS[name]! : name;
}
