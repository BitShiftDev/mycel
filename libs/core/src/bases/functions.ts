/**
 * Funktionen in Bases, nach der Liste in der öffentlichen Hilfe (Bauplan 5, P5). Lazy
 * ausgewertete Funktionen (`if`, `filter`, `map`, `reduce`) stehen beim Auswerter, weil sie
 * Ausdrücke statt Werte bekommen.
 */
import { t } from '@mycel/i18n';
import {
  BasesDate,
  BasesDuration,
  parseBasesDate,
  parseBasesDuration,
  relativeDate,
} from './dates';
import { fileTags, isUrlText, parseWikiLink } from './file-values';
import {
  BasesError,
  BasesEvaluationError,
  BasesFile,
  BasesHtml,
  BasesIcon,
  BasesImage,
  BasesLink,
  BasesTag,
  BasesUrl,
  compareValues,
  isEmptyValue,
  isList,
  isObject,
  isTruthy,
  resolveLink,
  typeName,
  valuesEqual,
  valueToText,
  type BasesEnvironment,
  type BasesValue,
} from './values';

export interface CallContext {
  readonly env: BasesEnvironment;
  /** Notiz, von der aus Links aus Texten gelten. */
  readonly sourcePath: string;
}

type Args = readonly BasesValue[];

/** Längste Zeichenfolge, die `repeat()` erzeugt; mehr würde die App anhalten. */
const MAX_REPEAT_LENGTH = 100_000;

function required(args: Args, index: number, name: string): BasesValue {
  if (index >= args.length) {
    throw new BasesEvaluationError(t('baseErrors.argumentMissing', { name }));
  }
  return args[index]!;
}

/** Der Wert als Zahl; `null` bleibt `null`. */
export function toNumber(value: BasesValue, env: BasesEnvironment): number | null {
  if (value === null) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return Number(value);
  if (value instanceof BasesDate) return value.time;
  if (value instanceof BasesDuration) return value.total;
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  throw new BasesEvaluationError(t('baseErrors.notANumber', { value: valueToText(value, env) }));
}

function numberArg(args: Args, index: number, name: string, env: BasesEnvironment): number {
  return toNumber(required(args, index, name), env) ?? 0;
}

function textArg(args: Args, index: number, name: string, env: BasesEnvironment): string {
  return valueToText(required(args, index, name), env);
}

function toDate(value: BasesValue, env: BasesEnvironment): BasesDate | null {
  if (value === null || value instanceof BasesDate) return value;
  const date = parseBasesDate(valueToText(value, env));
  if (!date) {
    throw new BasesEvaluationError(t('baseErrors.notADate', { value: valueToText(value, env) }));
  }
  return date;
}

export function toDuration(value: BasesValue, env: BasesEnvironment): BasesDuration {
  if (value instanceof BasesDuration) return value;
  const duration = typeof value === 'string' ? parseBasesDuration(value) : null;
  if (!duration) {
    throw new BasesEvaluationError(
      t('baseErrors.notADuration', { value: valueToText(value, env) }),
    );
  }
  return duration;
}

/** Datei hinter einem Wert: Datei, Link oder Pfad. */
export function toFile(value: BasesValue, context: CallContext): BasesFile | null {
  if (value instanceof BasesFile) return value;
  if (value === null) return null;
  const link =
    value instanceof BasesLink
      ? value
      : (parseWikiLink(valueToText(value, context.env), context.sourcePath) ??
        new BasesLink(valueToText(value, context.env), context.sourcePath));
  const file = resolveLink(link, context.env);
  return file ? new BasesFile(file) : null;
}

function makeLink(args: Args, context: CallContext): BasesValue {
  const target = required(args, 0, 'link');
  const display = args[1] ?? null;
  if (target === null) return null;
  if (target instanceof BasesFile) {
    return new BasesLink(target.file.path, context.sourcePath, display ?? target.file.basename);
  }
  if (target instanceof BasesLink) {
    return new BasesLink(target.target, target.sourcePath, display ?? target.display);
  }
  const text = target instanceof BasesUrl ? target.url : valueToText(target, context.env);
  if (isUrlText(text)) return new BasesUrl(text, display);
  const wiki = parseWikiLink(text, context.sourcePath);
  if (wiki) return new BasesLink(wiki.target, wiki.sourcePath, display ?? wiki.display);
  return new BasesLink(text, context.sourcePath, display);
}

function extreme(
  name: string,
  args: Args,
  env: BasesEnvironment,
  pick: (...values: number[]) => number,
): number | null {
  const numbers = args.flatMap((value) => {
    const number = toNumber(value, env);
    return number === null ? [] : [number];
  });
  required(args, 0, name);
  return numbers.length > 0 ? numbers.reduce((a, b) => pick(a, b)) : null;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

type GlobalFunction = (args: Args, context: CallContext) => BasesValue;

const GLOBALS: Readonly<Record<string, GlobalFunction>> = {
  escapeHTML: (args, { env }) =>
    textArg(args, 0, 'escapeHTML', env).replace(/[&<>"']/g, (char) => ESCAPES[char]!),
  date: (args, { env }) => toDate(required(args, 0, 'date'), env),
  duration: (args, { env }) => toDuration(required(args, 0, 'duration'), env),
  file: (args, context) => toFile(required(args, 0, 'file'), context),
  html: (args, { env }) => new BasesHtml(textArg(args, 0, 'html', env)),
  icon: (args, { env }) => new BasesIcon(textArg(args, 0, 'icon', env)),
  image: (args, context) => {
    const value = required(args, 0, 'image');
    if (value === null) return null;
    if (value instanceof BasesUrl) return new BasesImage(value.url);
    if (typeof value === 'string' && isUrlText(value)) return new BasesImage(value);
    const file = toFile(value, context);
    return file ? new BasesImage(file.file) : null;
  },
  link: makeLink,
  list: (args) => {
    const value = required(args, 0, 'list');
    if (value === null) return [];
    return isList(value) ? value : [value];
  },
  max: (args, { env }) => extreme('max', args, env, Math.max),
  min: (args, { env }) => extreme('min', args, env, Math.min),
  now: (_args, { env }) => new BasesDate(env.now().getTime(), true),
  number: (args, { env }) => toNumber(required(args, 0, 'number'), env),
  random: (_args, { env }) => env.random(),
  today: (_args, { env }) => new BasesDate(env.now().getTime(), true).dayOnly(),
};

export function callGlobal(name: string, args: Args, context: CallContext): BasesValue {
  if (!Object.hasOwn(GLOBALS, name)) {
    throw new BasesEvaluationError(t('baseErrors.unknownFunction', { name }));
  }
  return GLOBALS[name]!(args, context);
}

type Method<T> = (target: T, args: Args, context: CallContext) => BasesValue;
type Methods<T> = Readonly<Record<string, Method<T>>>;

const ANY_METHODS: Methods<BasesValue> = {
  isTruthy: (target) => isTruthy(target),
  isType: (target, args, { env }) => textArg(args, 0, 'isType', env) === typeName(target),
  // Der Typ steht dabei, weil TypeScript hier sonst an `Object.prototype.toString` denkt.
  toString: ((target, _args, { env }) => valueToText(target, env)) as Method<BasesValue>,
  isEmpty: (target) => isEmptyValue(target),
};

const DATE_METHODS: Methods<BasesDate> = {
  date: (target) => target.dayOnly(),
  format: (target, args, { env }) =>
    env.formatDate(target.toDate(), textArg(args, 0, 'format', env)),
  time: (target, _args, { env }) => env.formatDate(target.toDate(), 'HH:mm:ss'),
  relative: (target, _args, { env }) => relativeDate(target, env.now()),
  isEmpty: () => false,
};

function texts(args: Args, env: BasesEnvironment): string[] {
  return args.map((value) => valueToText(value, env));
}

const STRING_METHODS: Methods<string> = {
  contains: (target, args, { env }) => target.includes(textArg(args, 0, 'contains', env)),
  containsAll: (target, args, { env }) => texts(args, env).every((part) => target.includes(part)),
  containsAny: (target, args, { env }) => texts(args, env).some((part) => target.includes(part)),
  endsWith: (target, args, { env }) => target.endsWith(textArg(args, 0, 'endsWith', env)),
  startsWith: (target, args, { env }) => target.startsWith(textArg(args, 0, 'startsWith', env)),
  lower: (target) => target.toLowerCase(),
  title: (target) =>
    target.replace(
      /(^|[\s\-/(])(\p{L})(\p{L}*)/gu,
      (_match, before: string, first: string, rest: string) =>
        before + first.toUpperCase() + rest.toLowerCase(),
    ),
  trim: (target) => target.trim(),
  reverse: (target) => [...target].reverse().join(''),
  repeat: (target, args, { env }) => {
    const count = Math.max(0, Math.floor(numberArg(args, 0, 'repeat', env)));
    if (target.length * count > MAX_REPEAT_LENGTH) {
      throw new BasesEvaluationError(t('baseErrors.repeatTooLong'));
    }
    return target.repeat(count);
  },
  replace: (target, args, { env }) => {
    const pattern = required(args, 0, 'replace');
    const replacement = textArg(args, 1, 'replace', env);
    return pattern instanceof RegExp
      ? target.replace(pattern, replacement)
      : target.replaceAll(valueToText(pattern, env), replacement);
  },
  slice: (target, args, { env }) =>
    target.slice(
      numberArg(args, 0, 'slice', env),
      args.length > 1 ? numberArg(args, 1, 'slice', env) : undefined,
    ),
  split: (target, args, { env }) => {
    const separator = required(args, 0, 'split');
    const parts = target.split(
      separator instanceof RegExp ? separator : valueToText(separator, env),
    );
    return args.length > 1 ? parts.slice(0, numberArg(args, 1, 'split', env)) : parts;
  },
};

const NUMBER_METHODS: Methods<number> = {
  abs: (target) => Math.abs(target),
  ceil: (target) => Math.ceil(target),
  floor: (target) => Math.floor(target),
  round: (target, args, { env }) => {
    const factor = 10 ** (args.length > 0 ? numberArg(args, 0, 'round', env) : 0);
    return Math.round(target * factor) / factor;
  },
  toFixed: (target, args, { env }) => {
    const digits = numberArg(args, 0, 'toFixed', env);
    return target.toFixed(Math.min(100, Math.max(0, digits)));
  },
};

function includes(list: readonly BasesValue[], value: BasesValue, env: BasesEnvironment): boolean {
  return list.some((item) => valuesEqual(item, value, env));
}

/** Ohne Doppelte, in der Reihenfolge des ersten Vorkommens. */
export function uniqueValues(
  list: readonly BasesValue[],
  env: BasesEnvironment,
): readonly BasesValue[] {
  const seen = new Map<string, BasesValue[]>();
  return list.filter((item) => {
    // Erst grob nach Text gruppieren, damit lange Listen nicht quadratisch verglichen werden.
    const key = valueToText(
      item instanceof BasesLink ? (toFile(item, { env, sourcePath: '' }) ?? item) : item,
      env,
    ).toLowerCase();
    const group = seen.get(key);
    if (!group) seen.set(key, [item]);
    else if (includes(group, item, env)) return false;
    else group.push(item);
    return true;
  });
}

const LIST_METHODS: Methods<readonly BasesValue[]> = {
  contains: (target, args, { env }) => includes(target, required(args, 0, 'contains'), env),
  containsAll: (target, args, { env }) => args.every((value) => includes(target, value, env)),
  containsAny: (target, args, { env }) => args.some((value) => includes(target, value, env)),
  flat: (target) => (target as readonly unknown[]).flat(Infinity) as BasesValue[],
  join: (target, args, { env }) =>
    target.map((item) => valueToText(item, env)).join(textArg(args, 0, 'join', env)),
  reverse: (target) => [...target].reverse(),
  slice: (target, args, { env }) =>
    target.slice(
      numberArg(args, 0, 'slice', env),
      args.length > 1 ? numberArg(args, 1, 'slice', env) : undefined,
    ),
  sort: (target, _args, { env }) => [...target].sort((a, b) => compareValues(a, b, env)),
  unique: (target, _args, { env }) => uniqueValues(target, env),
  // Steht nicht in der Funktionsliste, aber im Beispiel der Syntaxseite (`values.mean()`).
  mean: (target, _args, { env }) => {
    const numbers = target.filter((item) => typeof item === 'number');
    if (numbers.length === 0) return null;
    return toNumber(numbers.reduce((sum, item) => sum + item, 0) / numbers.length, env);
  },
};

const LINK_METHODS: Methods<BasesLink> = {
  asFile: (target, _args, context) => toFile(target, context),
  linksTo: (target, args, context) => {
    const source = toFile(target, context);
    return source ? hasLink(source, required(args, 0, 'linksTo'), context) : false;
  },
};

function hasLink(source: BasesFile, other: BasesValue, context: CallContext): boolean {
  const target = toFile(other, context);
  if (!target) return false;
  return Boolean(context.env.metadataCache.resolvedLinks[source.file.path]?.[target.file.path]);
}

const FILE_METHODS: Methods<BasesFile> = {
  asLink: (target, args, context) =>
    new BasesLink(target.file.path, context.sourcePath, args[0] ?? target.file.basename),
  hasLink: (target, args, context) => hasLink(target, required(args, 0, 'hasLink'), context),
  hasProperty: (target, args, { env }) => {
    const name = textArg(args, 0, 'hasProperty', env).toLowerCase();
    const frontmatter = env.metadataCache.getFileCache(target.file)?.frontmatter ?? {};
    return Object.keys(frontmatter).some((key) => key.toLowerCase() === name);
  },
  hasTag: (target, args, { env }) => {
    const wanted = texts(args, env).map((tag) => tag.replace(/^#/, '').toLowerCase());
    const cache = env.metadataCache.getFileCache(target.file);
    return fileTags(cache).some(({ name }) => {
      const tag = name.toLowerCase();
      return wanted.some((value) => tag === value || tag.startsWith(`${value}/`));
    });
  },
  inFolder: (target, args, { env }) => {
    const folder = textArg(args, 0, 'inFolder', env).replace(/^\/+|\/+$/g, '');
    return folder === '' || target.file.path.startsWith(`${folder}/`);
  },
};

const OBJECT_METHODS: Methods<Readonly<Record<string, BasesValue>>> = {
  keys: (target) => Object.keys(target),
  values: (target) => Object.values(target),
};

const REGEXP_METHODS: Methods<RegExp> = {
  matches: (target, args, { env }) => {
    // Mit `g` oder `y` merkt sich der Ausdruck die Stelle; jede Zeile beginnt vorn.
    target.lastIndex = 0;
    return target.test(textArg(args, 0, 'matches', env));
  },
};

/** Was Methoden auf fehlenden Werten ergeben, statt einen Fehler zu zeigen. */
const FALSE_ON_NULL = new Set([
  'contains',
  'containsAll',
  'containsAny',
  'startsWith',
  'endsWith',
  'matches',
  'hasTag',
  'hasLink',
  'hasProperty',
  'inFolder',
  'linksTo',
]);

function methodsFor(target: BasesValue): Methods<never> | null {
  if (typeof target === 'string') return STRING_METHODS;
  if (typeof target === 'number') return NUMBER_METHODS;
  if (isList(target)) return LIST_METHODS;
  if (target instanceof BasesDate) return DATE_METHODS;
  if (target instanceof BasesLink) return LINK_METHODS;
  if (target instanceof BasesFile) return FILE_METHODS;
  if (target instanceof RegExp) return REGEXP_METHODS;
  return isObject(target) ? OBJECT_METHODS : null;
}

export function callMethod(
  target: BasesValue,
  name: string,
  args: Args,
  context: CallContext,
): BasesValue {
  if (target instanceof BasesError) throw new BasesEvaluationError(target.message);
  // Adressen und Tags können, was Texte können.
  const value =
    target instanceof BasesUrl
      ? target.url
      : target instanceof BasesTag
        ? `#${target.name}`
        : target;
  const own = methodsFor(value);
  if (own && Object.hasOwn(own, name)) {
    return (own[name] as Method<BasesValue>)(value, args, context);
  }
  if (Object.hasOwn(ANY_METHODS, name)) return ANY_METHODS[name]!(target, args, context);
  if (value === null) {
    if (FALSE_ON_NULL.has(name)) return false;
    // Fehlende Eigenschaft: `price.toFixed(2)` bleibt leer.
    return null;
  }
  throw new BasesEvaluationError(t('baseErrors.unknownMethod', { name, type: typeName(target) }));
}
