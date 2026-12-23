/** Wertet Ausdrücke aus Bases-Dateien für eine Notiz aus (Bauplan 5, P5). */
import { t } from '@mycel/i18n';
import type { VaultFile } from '../vault/vault-entry';
import {
  addDuration,
  BasesDate,
  BasesDuration,
  dateDifference,
  durationField,
  parseBasesDate,
  parseBasesDuration,
} from './dates';
import type { BinaryOperator, Expression } from './expression-parser';
import { fileField, noteProperty } from './file-values';
import { callGlobal, callMethod, toNumber, type CallContext } from './functions';
import {
  BasesError,
  BasesEvaluationError,
  BasesFile,
  BasesThis,
  compareValues,
  createObject,
  isList,
  isObject,
  isTruthy,
  typeName,
  valuesEqual,
  valueToText,
  type BasesEnvironment,
  type BasesValue,
} from './values';

export interface EvaluationScope {
  readonly env: BasesEnvironment;
  /** Die Notiz der Zeile; `null` in Zusammenfassungen. */
  readonly file: VaultFile | null;
  /** Die Datei, in der die Base steht (`this`). */
  readonly thisFile: VaultFile | null;
  /** Wert der Formel `formula.<name>` für diese Notiz. */
  formula(name: string): BasesValue;
  /** Namen wie `value`, `index`, `acc` oder `values`. */
  readonly locals?: ReadonlyMap<string, BasesValue>;
}

function contextOf(scope: EvaluationScope): CallContext {
  return { env: scope.env, sourcePath: scope.file?.path ?? scope.thisFile?.path ?? '' };
}

function rowFile(scope: EvaluationScope): VaultFile {
  if (!scope.file) {
    throw new BasesEvaluationError(t('baseErrors.noSingleFile'));
  }
  return scope.file;
}

function resolveName(name: string, scope: EvaluationScope): BasesValue {
  const local = scope.locals?.get(name);
  if (local !== undefined) return local;
  if (name === 'file') return new BasesFile(rowFile(scope));
  if (name === 'this') return scope.thisFile ? new BasesThis(scope.thisFile) : null;
  if (name === 'note') return fileField(rowFile(scope), 'properties', scope.env)!;
  if (name === 'formula') {
    throw new BasesEvaluationError(t('baseErrors.formulaNameMissing'));
  }
  return noteProperty(rowFile(scope), name, scope.env);
}

function member(value: BasesValue, name: string, scope: EvaluationScope): BasesValue {
  if (value === null) return null;
  if (value instanceof BasesError) throw new BasesEvaluationError(value.message);
  if (typeof value === 'string' || isList(value)) {
    return name === 'length' ? value.length : null;
  }
  if (value instanceof BasesThis) {
    return fileField(value.file, name, scope.env) ?? noteProperty(value.file, name, scope.env);
  }
  if (value instanceof BasesFile) {
    const field = fileField(value.file, name, scope.env);
    if (field === undefined) {
      throw new BasesEvaluationError(t('baseErrors.unknownFileProperty', { name }));
    }
    return field;
  }
  if (value instanceof BasesDate) {
    const date = value.toDate();
    const fields: Readonly<Record<string, () => number>> = {
      year: () => date.getFullYear(),
      month: () => date.getMonth() + 1,
      day: () => date.getDate(),
      hour: () => date.getHours(),
      minute: () => date.getMinutes(),
      second: () => date.getSeconds(),
      millisecond: () => date.getMilliseconds(),
    };
    return Object.hasOwn(fields, name) ? fields[name]!() : null;
  }
  if (value instanceof BasesDuration) return durationField(value, name);
  if (!isObject(value)) return null;
  if (Object.hasOwn(value, name)) return value[name]!;
  const key = Object.keys(value).find((key) => key.toLowerCase() === name.toLowerCase());
  return key === undefined ? null : value[key]!;
}

/** `note.x`, `note["x"]` und `formula.x` lesen genau eine Eigenschaft, nicht erst alle. */
function property(object: Expression, name: string, scope: EvaluationScope): BasesValue {
  if (object.kind === 'name' && !scope.locals?.has(object.name)) {
    if (object.name === 'note') return noteProperty(rowFile(scope), name, scope.env);
    if (object.name === 'formula') return scope.formula(name);
  }
  return member(evaluate(object, scope), name, scope);
}

function indexed(object: Expression, index: Expression, scope: EvaluationScope): BasesValue {
  const key = evaluate(index, scope);
  if (typeof key !== 'number') return property(object, valueToText(key, scope.env), scope);
  const value = evaluate(object, scope);
  if (typeof value !== 'string' && !isList(value)) return null;
  return value[key] ?? null;
}

function withLocals(
  scope: EvaluationScope,
  entries: readonly (readonly [string, BasesValue])[],
): EvaluationScope {
  return { ...scope, locals: new Map([...(scope.locals ?? []), ...entries]) };
}

/** `filter`, `map` und `reduce` werten ihr Argument je Element aus, mit `value` und `index`. */
function listExpression(
  list: readonly BasesValue[],
  name: string,
  args: readonly Expression[],
  scope: EvaluationScope,
): BasesValue {
  const body = args[0];
  if (!body) throw new BasesEvaluationError(t('baseErrors.expressionMissing', { name }));
  const run = (value: BasesValue, index: number, extra: readonly [string, BasesValue][] = []) =>
    evaluate(body, withLocals(scope, [['value', value], ['index', index], ...extra]));
  if (name === 'filter') return list.filter((value, index) => isTruthy(run(value, index)));
  if (name === 'map') return list.map((value, index) => run(value, index));
  const start = args[1] ? evaluate(args[1], scope) : null;
  return list.reduce<BasesValue>((acc, value, index) => run(value, index, [['acc', acc]]), start);
}

const LAZY_LIST_METHODS = new Set(['filter', 'map', 'reduce']);

function call(callee: Expression, args: readonly Expression[], scope: EvaluationScope): BasesValue {
  const values = () => args.map((arg) => evaluate(arg, scope));
  if (callee.kind === 'name') {
    if (callee.name !== 'if') return callGlobal(callee.name, values(), contextOf(scope));
    const [condition, whenTrue, whenFalse] = args;
    if (!condition || !whenTrue) {
      throw new BasesEvaluationError(t('baseErrors.ifIncomplete'));
    }
    const branch = isTruthy(evaluate(condition, scope)) ? whenTrue : whenFalse;
    return branch ? evaluate(branch, scope) : null;
  }
  if (callee.kind !== 'member') throw new BasesEvaluationError(t('baseErrors.notAFunction'));
  const target = evaluate(callee.object, scope);
  if (LAZY_LIST_METHODS.has(callee.name) && (isList(target) || target === null)) {
    return listExpression(target ?? [], callee.name, args, scope);
  }
  return callMethod(target, callee.name, values(), contextOf(scope));
}

/** Datum oder Text, der eines ist; sonst `null`. */
function asDate(value: BasesValue): BasesDate | null {
  if (value instanceof BasesDate) return value;
  return typeof value === 'string' ? parseBasesDate(value) : null;
}

function asDuration(value: BasesValue): BasesDuration | null {
  if (value instanceof BasesDuration) return value;
  return typeof value === 'string' ? parseBasesDuration(value) : null;
}

function mismatch(operator: string, a: BasesValue, b: BasesValue): never {
  throw new BasesEvaluationError(
    t('baseErrors.mismatch', { operator, left: typeName(a), right: typeName(b) }),
  );
}

function add(a: BasesValue, b: BasesValue, env: BasesEnvironment): BasesValue {
  if (a instanceof BasesDate || b instanceof BasesDate) {
    const date = a instanceof BasesDate ? a : (b as BasesDate);
    const other = date === a ? b : a;
    if (other === null) return null;
    const duration = asDuration(other);
    if (duration) return addDuration(date, duration);
    // `file.name + date` und Ähnliches ergibt Text.
    if (typeof other !== 'string') mismatch('+', a, b);
  }
  if (a instanceof BasesDuration || b instanceof BasesDuration) {
    if (a === null || b === null) return null;
    const left = asDuration(a);
    const right = asDuration(b);
    if (left && right) return left.plus(right);
  }
  if (typeof a === 'string' || typeof b === 'string') {
    return valueToText(a, env) + valueToText(b, env);
  }
  if (a === null || b === null) return null;
  return toNumber(a, env)! + toNumber(b, env)!;
}

function subtract(a: BasesValue, b: BasesValue, env: BasesEnvironment): BasesValue {
  if (a === null || b === null) return null;
  if (a instanceof BasesDate) {
    const date = asDate(b);
    if (date) return dateDifference(a, date);
    const duration = asDuration(b);
    return duration ? addDuration(a, duration.negate()) : mismatch('-', a, b);
  }
  if (b instanceof BasesDate) {
    const date = asDate(a);
    return date ? dateDifference(date, b) : mismatch('-', a, b);
  }
  if (a instanceof BasesDuration) {
    const duration = asDuration(b);
    return duration ? a.plus(duration.negate()) : mismatch('-', a, b);
  }
  return toNumber(a, env)! - toNumber(b, env)!;
}

function arithmetic(
  operator: BinaryOperator,
  a: BasesValue,
  b: BasesValue,
  env: BasesEnvironment,
): BasesValue {
  if (operator === '+') return add(a, b, env);
  if (operator === '-') return subtract(a, b, env);
  if (a === null || b === null) return null;
  if (operator === '*') {
    if (a instanceof BasesDuration) return a.times(toNumber(b, env)!);
    if (b instanceof BasesDuration) return b.times(toNumber(a, env)!);
    return toNumber(a, env)! * toNumber(b, env)!;
  }
  if (operator === '/') {
    if (a instanceof BasesDuration && !(b instanceof BasesDuration)) {
      return a.times(1 / toNumber(b, env)!);
    }
    return toNumber(a, env)! / toNumber(b, env)!;
  }
  return toNumber(a, env)! % toNumber(b, env)!;
}

/** `<`, `>` usw.; mit fehlenden Werten immer falsch. */
function ordered(
  operator: BinaryOperator,
  a: BasesValue,
  b: BasesValue,
  env: BasesEnvironment,
): boolean {
  if (a === null || b === null) return false;
  let left = a;
  let right = b;
  if (left instanceof BasesDate) right = asDate(right) ?? mismatch(operator, a, b);
  else if (right instanceof BasesDate) left = asDate(left) ?? mismatch(operator, a, b);
  else if (left instanceof BasesDuration) right = asDuration(right) ?? mismatch(operator, a, b);
  else if (typeof left === 'number' && typeof right === 'string') right = toNumber(right, env)!;
  else if (typeof right === 'number' && typeof left === 'string') left = toNumber(left, env)!;
  const order = compareValues(left, right, env);
  if (operator === '<') return order < 0;
  if (operator === '>') return order > 0;
  return operator === '<=' ? order <= 0 : order >= 0;
}

function binary(
  expression: Extract<Expression, { kind: 'binary' }>,
  scope: EvaluationScope,
): BasesValue {
  const { operator } = expression;
  const left = evaluate(expression.left, scope);
  if (operator === '&&') return isTruthy(left) && isTruthy(evaluate(expression.right, scope));
  if (operator === '||') return isTruthy(left) || isTruthy(evaluate(expression.right, scope));
  const right = evaluate(expression.right, scope);
  switch (operator) {
    case '==':
      return valuesEqual(left, right, scope.env);
    case '!=':
      return !valuesEqual(left, right, scope.env);
    case '<':
    case '>':
    case '<=':
    case '>=':
      return ordered(operator, left, right, scope.env);
    default:
      return arithmetic(operator, left, right, scope.env);
  }
}

/** @throws BasesEvaluationError */
export function evaluate(expression: Expression, scope: EvaluationScope): BasesValue {
  switch (expression.kind) {
    case 'literal':
      return expression.value;
    case 'regexp':
      try {
        return new RegExp(expression.source, expression.flags);
      } catch {
        throw new BasesEvaluationError(
          t('baseErrors.invalidRegExp', { source: expression.source }),
        );
      }
    case 'list':
      return expression.items.map((item) => evaluate(item, scope));
    case 'object':
      return createObject(expression.entries.map(([key, value]) => [key, evaluate(value, scope)]));
    case 'name':
      return resolveName(expression.name, scope);
    case 'member':
      return property(expression.object, expression.name, scope);
    case 'index':
      return indexed(expression.object, expression.index, scope);
    case 'call':
      return call(expression.callee, expression.args, scope);
    case 'unary': {
      const value = evaluate(expression.operand, scope);
      if (expression.operator === '!') return !isTruthy(value);
      if (value instanceof BasesDuration) return value.negate();
      const number = toNumber(value, scope.env);
      return number === null ? null : -number;
    }
    case 'binary':
      return binary(expression, scope);
  }
}
