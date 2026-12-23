/**
 * Führt eine Ansicht einer Base aus: filtern, Formeln rechnen, sortieren, begrenzen, gruppieren
 * und zusammenfassen (Bauplan 5, P5; Reihenfolge wie in der öffentlichen Hilfe).
 */
import { t } from '@mycel/i18n';
import type { VaultFile } from '../vault/vault-entry';
import {
  parsePropertyReference,
  propertyReference,
  type BaseDefinition,
  type BaseFilter,
  type BaseSort,
  type BaseViewDefinition,
} from './base-file';
import { evaluate, type EvaluationScope } from './evaluate';
import { parseExpression, type Expression } from './expression-parser';
import { fileField, noteProperty } from './file-values';
import { builtinSummary } from './summaries';
import {
  BasesError,
  BasesEvaluationError,
  compareValues,
  isEmptyValue,
  isTruthy,
  typeName,
  valuesEqual,
  valueToText,
  type BasesEnvironment,
  type BasesValue,
} from './values';

export interface BaseRow {
  readonly file: VaultFile;
  /** Wert einer Eigenschaft (`file.name`, `note.age`, `formula.x`); Fehler als `BasesError`. */
  value(id: string): BasesValue;
}

export interface BaseSummaryResult {
  /** Name wie in der Datei, etwa `Average`. */
  readonly name: string;
  readonly value: BasesValue;
}

export interface BaseGroup {
  /** `null`: Zeilen ohne Wert. */
  readonly key: BasesValue;
  readonly rows: readonly BaseRow[];
  /** Je Spalte mit Zusammenfassung. */
  readonly summaries: ReadonlyMap<string, BaseSummaryResult>;
}

export interface BaseResult {
  readonly columns: readonly string[];
  /** Sortiert und begrenzt. */
  readonly rows: readonly BaseRow[];
  /** Zahl der Treffer vor dem Begrenzen. */
  readonly total: number;
  /** `null` ohne `groupBy`. */
  readonly groups: readonly BaseGroup[] | null;
  /** Über alle gezeigten Zeilen. */
  readonly summaries: ReadonlyMap<string, BaseSummaryResult>;
  /** Warum Dateien fehlen könnten, in Klartext. */
  readonly problems: readonly string[];
}

export interface BaseQueryOptions {
  readonly base: BaseDefinition;
  readonly view: BaseViewDefinition;
  readonly env: BasesEnvironment;
  /** Die Datei, in der die Base steht (`this`). */
  readonly thisFile: VaultFile | null;
  /** Die Dateien, die in Frage kommen; üblich ist der ganze Vault. */
  readonly files: readonly VaultFile[];
}

/** Ein Ausdruck, der sich nicht lesen lässt; ohne ihn wäre das Ergebnis irreführend. */
export class BaseQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BaseQueryError';
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Formula = Expression | BasesError;

class Query {
  private readonly formulas = new Map<string, Formula>();
  private readonly summaries = new Map<string, Formula>();
  /** Fehler je Filterausdruck: erste Meldung und Zahl der betroffenen Dateien. */
  private readonly failures = new Map<string, { message: string; count: number }>();

  constructor(private readonly options: BaseQueryOptions) {}

  run(): BaseResult {
    const { base, view, files } = this.options;
    const filters = [base.filters, view.filters].flatMap((filter) =>
      filter === null ? [] : [this.compile(filter)],
    );
    const matching = files
      .map((file) => this.row(file))
      .filter((row) => filters.every((filter) => filter(row)));
    const sorted = this.sort(matching, view.sort);
    const rows = view.limit === null ? sorted : sorted.slice(0, view.limit);
    return {
      columns: view.order,
      rows,
      total: sorted.length,
      groups: view.groupBy ? this.group(rows, view.groupBy) : null,
      summaries: this.summarize(rows),
      problems: [...this.failures].map(([filter, { message, count }]) =>
        t('baseErrors.filterFailed', { filter, count, reason: message }),
      ),
    };
  }

  private compile(filter: BaseFilter): (row: Row) => boolean {
    if (typeof filter === 'string') {
      let expression: Expression;
      try {
        expression = parseExpression(filter);
      } catch (error) {
        throw new BaseQueryError(
          t('baseErrors.inFilter', { name: filter, reason: messageOf(error) }),
        );
      }
      return (row) => {
        try {
          return isTruthy(evaluate(expression, row.scope));
        } catch (error) {
          const failure = this.failures.get(filter);
          if (failure) failure.count++;
          else this.failures.set(filter, { message: messageOf(error), count: 1 });
          return false;
        }
      };
    }
    if ('and' in filter) {
      const parts = filter.and.map((part) => this.compile(part));
      return (row) => parts.every((part) => part(row));
    }
    if ('or' in filter) {
      const parts = filter.or.map((part) => this.compile(part));
      return (row) => parts.length === 0 || parts.some((part) => part(row));
    }
    const parts = filter.not.map((part) => this.compile(part));
    return (row) => !parts.some((part) => part(row));
  }

  private row(file: VaultFile): Row {
    return new Row(file, this.options, (name, row) => this.formula(name, row));
  }

  private parsed(
    cache: Map<string, Formula>,
    name: string,
    source: string,
    label: 'baseErrors.inFormula' | 'baseErrors.inSummary',
  ): Formula {
    let formula = cache.get(name);
    if (!formula) {
      try {
        formula = parseExpression(source);
      } catch (error) {
        formula = new BasesError(t(label, { name, reason: messageOf(error) }));
      }
      cache.set(name, formula);
    }
    return formula;
  }

  private formula(name: string, row: Row): BasesValue {
    const source = this.options.base.formulas.get(name);
    if (source === undefined)
      throw new BasesEvaluationError(t('baseErrors.unknownFormula', { name }));
    const formula = this.parsed(this.formulas, name, source, 'baseErrors.inFormula');
    if (formula instanceof BasesError) throw new BasesEvaluationError(formula.message);
    return evaluate(formula, row.scope);
  }

  private sort(rows: Row[], sorts: readonly BaseSort[]): Row[] {
    const { env } = this.options;
    const order: readonly BaseSort[] =
      sorts.length > 0 ? sorts : [{ property: 'file.name', direction: 'ASC' }];
    return rows.sort((a, b) => {
      for (const { property, direction } of order) {
        const left = a.value(property);
        const right = b.value(property);
        const missing = Number(isMissing(left)) - Number(isMissing(right));
        // Fehlende Werte stehen in beiden Richtungen unten, damit oben immer etwas steht.
        if (missing !== 0) return missing;
        const result = isMissing(left) ? 0 : compareValues(left, right, env);
        if (result !== 0) return direction === 'DESC' ? -result : result;
      }
      return a.file.path.localeCompare(b.file.path);
    });
  }

  private group(rows: readonly BaseRow[], groupBy: BaseSort): BaseGroup[] {
    const { env, view } = this.options;
    const groups = new Map<string, { key: BasesValue; rows: BaseRow[] }>();
    for (const row of rows) {
      const value = row.value(groupBy.property);
      const key = isMissing(value) ? null : value;
      const id = key === null ? '' : `${typeName(key)}:${valueToText(key, env).toLowerCase()}`;
      const group = groups.get(id);
      if (group) group.rows.push(row);
      else groups.set(id, { key, rows: [row] });
    }
    const ordered = [...groups.values()].sort((a, b) => {
      if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
      const result = compareValues(a.key, b.key, env);
      return groupBy.direction === 'DESC' ? -result : result;
    });
    const shown = view.groupOrder
      ? view.groupOrder.map((wanted) => this.pickGroup(ordered, wanted))
      : ordered;
    return shown.map(({ key, rows }) => ({ key, rows, summaries: this.summarize(rows) }));
  }

  /** Die Gruppe zu einem Eintrag aus `groupOrder`; ohne Treffer eine leere. */
  private pickGroup(
    groups: readonly { key: BasesValue; rows: BaseRow[] }[],
    wanted: unknown,
  ): { key: BasesValue; rows: BaseRow[] } {
    const { env } = this.options;
    if (wanted === null || wanted === undefined || wanted === '') {
      return groups.find((group) => group.key === null) ?? { key: null, rows: [] };
    }
    const text = String(wanted).toLowerCase();
    const found = groups.find(
      ({ key }) =>
        key !== null &&
        (valuesEqual(key, String(wanted), env) || valueToText(key, env).toLowerCase() === text),
    );
    return found ?? { key: String(wanted), rows: [] };
  }

  private summarize(rows: readonly BaseRow[]): Map<string, BaseSummaryResult> {
    const result = new Map<string, BaseSummaryResult>();
    for (const [property, name] of this.options.view.summaries) {
      const values = rows.map((row) => {
        const value = row.value(property);
        return value instanceof BasesError ? null : value;
      });
      result.set(property, { name, value: this.summary(name, values) });
    }
    return result;
  }

  private summary(name: string, values: readonly BasesValue[]): BasesValue {
    const { base, env, thisFile } = this.options;
    const source = base.summaries.get(name);
    if (source === undefined) {
      const builtin = builtinSummary(name);
      return builtin
        ? builtin(values, env)
        : new BasesError(t('baseErrors.unknownSummary', { name }));
    }
    const formula = this.parsed(this.summaries, name, source, 'baseErrors.inSummary');
    if (formula instanceof BasesError) return formula;
    try {
      return evaluate(formula, {
        env,
        file: null,
        thisFile,
        formula: () => {
          throw new BasesEvaluationError(t('baseErrors.summaryOnlyValues'));
        },
        locals: new Map([['values', values]]),
      });
    } catch (error) {
      return new BasesError(messageOf(error));
    }
  }
}

function isMissing(value: BasesValue): boolean {
  return value instanceof BasesError || isEmptyValue(value);
}

class Row implements BaseRow {
  readonly scope: EvaluationScope;
  private readonly values = new Map<string, BasesValue>();
  /** Formeln, die gerade gerechnet werden; gegen Verweise im Kreis. */
  private readonly pending = new Set<string>();

  constructor(
    readonly file: VaultFile,
    options: BaseQueryOptions,
    private readonly compute: (name: string, row: Row) => BasesValue,
  ) {
    this.scope = {
      env: options.env,
      file,
      thisFile: options.thisFile,
      formula: (name) => this.formula(name),
    };
  }

  value(id: string): BasesValue {
    const reference = propertyReference(id);
    let value = this.values.get(reference);
    if (value === undefined) {
      try {
        value = this.read(reference);
      } catch (error) {
        value = new BasesError(messageOf(error));
      }
      this.values.set(reference, value);
    }
    return value;
  }

  private read(reference: string): BasesValue {
    const { type, name } = parsePropertyReference(reference);
    if (type === 'formula') return this.formula(name);
    if (type === 'note') return noteProperty(this.file, name, this.scope.env);
    const value = fileField(this.file, name, this.scope.env);
    if (value === undefined) {
      throw new BasesEvaluationError(t('baseErrors.unknownFileProperty', { name }));
    }
    return value;
  }

  private formula(name: string): BasesValue {
    const reference = `formula.${name}`;
    const known = this.values.get(reference);
    if (known instanceof BasesError) throw new BasesEvaluationError(known.message);
    if (known !== undefined) return known;
    if (this.pending.has(name)) {
      throw new BasesEvaluationError(t('baseErrors.circularFormula', { name }));
    }
    this.pending.add(name);
    try {
      const value = this.compute(name, this);
      this.values.set(reference, value);
      return value;
    } finally {
      this.pending.delete(name);
    }
  }
}

/** @throws BaseQueryError wenn sich ein Filter nicht lesen lässt */
export function runBaseQuery(options: BaseQueryOptions): BaseResult {
  return new Query(options).run();
}
