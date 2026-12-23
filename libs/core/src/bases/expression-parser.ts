/**
 * Ausdrücke in Filtern, Formeln und Zusammenfassungen von Bases (Bauplan 5, P5). Die Syntax ist
 * die aus der öffentlichen Hilfe: Operatoren und Literale wie in JavaScript, Funktionsaufrufe,
 * Punkt- und Klammerzugriff. Eigener Parser statt `eval`, weil `.base`-Dateien aus fremden Vaults
 * nie Code ausführen dürfen (Bauplan 6.4).
 */
import { t } from '@mycel/i18n';

export type BinaryOperator =
  '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '>' | '<=' | '>=' | '&&' | '||';

export type Expression =
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null }
  | { readonly kind: 'regexp'; readonly source: string; readonly flags: string }
  | { readonly kind: 'list'; readonly items: readonly Expression[] }
  | { readonly kind: 'object'; readonly entries: readonly (readonly [string, Expression])[] }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'member'; readonly object: Expression; readonly name: string }
  | { readonly kind: 'index'; readonly object: Expression; readonly index: Expression }
  | { readonly kind: 'call'; readonly callee: Expression; readonly args: readonly Expression[] }
  | { readonly kind: 'unary'; readonly operator: '!' | '-'; readonly operand: Expression }
  | {
      readonly kind: 'binary';
      readonly operator: BinaryOperator;
      readonly left: Expression;
      readonly right: Expression;
    };

export class ExpressionSyntaxError extends Error {
  constructor(
    message: string,
    /** Stelle im Ausdruck, ab 0. */
    readonly offset: number,
  ) {
    super(t('baseErrors.atCharacter', { message, position: offset + 1 }));
    this.name = 'ExpressionSyntaxError';
  }
}

type TokenType = 'number' | 'string' | 'regexp' | 'name' | 'punct' | 'end';

interface Token {
  readonly type: TokenType;
  /** Bei Texten der Inhalt ohne Anführungszeichen, bei Ausdrücken der Quelltext. */
  readonly value: string;
  readonly flags?: string;
  readonly offset: number;
}

const PUNCTUATION = [
  '===',
  '!==',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
  '!',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  '.',
  ':',
];

const NAME_START = /[\p{L}_$]/u;
const NAME_PART = /[\p{L}\p{M}\p{N}_$]/u;
const NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/;
const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: '\r' };

/** Tiefer verschachtelt schreibt niemand von Hand; die Grenze schützt vor Stapelüberlauf. */
const MAX_DEPTH = 100;

/** Ob nach diesem Zeichen ein Wert zu Ende ist; dann ist `/` eine Division. */
function endsValue(token: Token | undefined): boolean {
  if (!token) return false;
  if (token.type === 'punct') return [')', ']', '}'].includes(token.value);
  return true;
}

function readString(source: string, start: number): { value: string; end: number } {
  const quote = source[start];
  let value = '';
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i]!;
    if (char === quote) return { value, end: i + 1 };
    if (char === '\\' && i + 1 < source.length) {
      const next = source[++i]!;
      value += ESCAPES[next] ?? next;
    } else {
      value += char;
    }
  }
  throw new ExpressionSyntaxError(t('baseErrors.quoteNotClosed'), start);
}

function readRegExp(source: string, start: number): Token & { end: number } {
  let inClass = false;
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i]!;
    if (char === '\\') i++;
    else if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) {
      const flags = /^[a-z]*/.exec(source.slice(i + 1))![0];
      return {
        type: 'regexp',
        value: source.slice(start + 1, i),
        flags,
        offset: start,
        end: i + 1 + flags.length,
      };
    }
  }
  throw new ExpressionSyntaxError(t('baseErrors.regExpNotClosed'), start);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i]!;
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    const number = /[\d.]/.test(char) ? NUMBER.exec(source.slice(i)) : null;
    // `.5` ist eine Zahl, `x.5` gibt es nicht; nach einem Wert ist der Punkt ein Zugriff.
    if (number && (char !== '.' || !endsValue(tokens.at(-1)))) {
      tokens.push({ type: 'number', value: number[0], offset: i });
      i += number[0].length;
    } else if (char === '"' || char === "'") {
      const { value, end } = readString(source, i);
      tokens.push({ type: 'string', value, offset: i });
      i = end;
    } else if (NAME_START.test(char)) {
      let end = i + 1;
      while (end < source.length && NAME_PART.test(source[end]!)) end++;
      tokens.push({ type: 'name', value: source.slice(i, end), offset: i });
      i = end;
    } else if (char === '/' && !endsValue(tokens.at(-1))) {
      const token = readRegExp(source, i);
      tokens.push(token);
      i = token.end;
    } else {
      const punct = PUNCTUATION.find((candidate) => source.startsWith(candidate, i));
      if (!punct)
        throw new ExpressionSyntaxError(
          t('baseErrors.unexpectedCharacter', { character: char }),
          i,
        );
      tokens.push({ type: 'punct', value: punct, offset: i });
      i += punct.length;
    }
  }
  tokens.push({ type: 'end', value: '', offset: source.length });
  return tokens;
}

/** Operatoren nach Bindungsstärke, schwächste zuerst. */
const PRECEDENCE: readonly (readonly string[])[] = [
  ['||'],
  ['&&'],
  ['==', '!=', '===', '!=='],
  ['<', '>', '<=', '>='],
  ['+', '-'],
  ['*', '/', '%'],
];

class Parser {
  private position = 0;
  private depth = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): Expression {
    const expression = this.expression();
    const rest = this.peek();
    if (rest.type !== 'end') this.fail(t('baseErrors.unexpected', { text: rest.value }), rest);
    return expression;
  }

  private expression(): Expression {
    return this.binary(0);
  }

  private binary(level: number): Expression {
    const operators = PRECEDENCE[level];
    if (!operators) return this.unary();
    let left = this.binary(level + 1);
    let links = 0;
    while (this.peek().type === 'punct' && operators.includes(this.peek().value)) {
      // Auch eine lange Kette `a + a + …` ergibt einen tiefen Baum.
      if (++links > MAX_DEPTH * 10) this.fail(t('baseErrors.tooLong'), this.peek());
      const operator = this.next().value.replace(/^([!=]=)=$/, '$1') as BinaryOperator;
      left = { kind: 'binary', operator, left, right: this.binary(level + 1) };
    }
    return left;
  }

  private unary(): Expression {
    const token = this.peek();
    if (token.type === 'punct' && (token.value === '!' || token.value === '-')) {
      this.next();
      return this.nested(() => ({
        kind: 'unary',
        operator: token.value as '!',
        operand: this.unary(),
      }));
    }
    return this.postfix();
  }

  private postfix(): Expression {
    let expression = this.primary();
    let links = 0;
    for (;;) {
      if (++links > MAX_DEPTH * 10) this.fail(t('baseErrors.tooLong'), this.peek());
      if (this.take('.')) {
        const name = this.next();
        if (name.type !== 'name') this.fail(t('baseErrors.nameMissing'), name);
        expression = { kind: 'member', object: expression, name: name.value };
      } else if (this.take('[')) {
        const index = this.nested(() => this.expression());
        this.expect(']');
        expression = { kind: 'index', object: expression, index };
      } else if (this.take('(')) {
        const args = this.nested(() => this.items(')'));
        expression = { kind: 'call', callee: expression, args };
      } else {
        return expression;
      }
    }
  }

  private primary(): Expression {
    const token = this.next();
    switch (token.type) {
      case 'number':
        return { kind: 'literal', value: Number(token.value) };
      case 'string':
        return { kind: 'literal', value: token.value };
      case 'regexp':
        return { kind: 'regexp', source: token.value, flags: token.flags ?? '' };
      case 'name':
        if (token.value === 'true' || token.value === 'false') {
          return { kind: 'literal', value: token.value === 'true' };
        }
        if (token.value === 'null') return { kind: 'literal', value: null };
        return { kind: 'name', name: token.value };
      case 'punct':
        if (token.value === '(') {
          const inner = this.nested(() => this.expression());
          this.expect(')');
          return inner;
        }
        if (token.value === '[') {
          return { kind: 'list', items: this.nested(() => this.items(']')) };
        }
        if (token.value === '{') return this.nested(() => this.object());
        return this.fail(t('baseErrors.unexpected', { text: token.value }), token);
      case 'end':
        return this.fail(t('baseErrors.incomplete'), token);
    }
  }

  private items(close: string): Expression[] {
    const items: Expression[] = [];
    while (!this.take(close)) {
      items.push(this.expression());
      if (!this.take(',')) {
        this.expect(close);
        break;
      }
    }
    return items;
  }

  private object(): Expression {
    const entries: [string, Expression][] = [];
    while (!this.take('}')) {
      const key = this.next();
      if (key.type !== 'string' && key.type !== 'name') this.fail(t('baseErrors.keyMissing'), key);
      this.expect(':');
      entries.push([key.value, this.expression()]);
      if (!this.take(',')) {
        this.expect('}');
        break;
      }
    }
    return { kind: 'object', entries };
  }

  private nested<T>(parse: () => T): T {
    if (++this.depth > MAX_DEPTH) this.fail(t('baseErrors.tooDeep'), this.peek());
    try {
      return parse();
    } finally {
      this.depth--;
    }
  }

  private peek(): Token {
    return this.tokens[this.position]!;
  }

  private next(): Token {
    const token = this.peek();
    if (token.type !== 'end') this.position++;
    return token;
  }

  private take(punct: string): boolean {
    const token = this.peek();
    if (token.type !== 'punct' || token.value !== punct) return false;
    this.position++;
    return true;
  }

  private expect(punct: string): void {
    if (!this.take(punct)) this.fail(t('baseErrors.missing', { text: punct }), this.peek());
  }

  private fail(message: string, token: Token): never {
    throw new ExpressionSyntaxError(message, token.offset);
  }
}

/** @throws ExpressionSyntaxError */
export function parseExpression(source: string): Expression {
  return new Parser(tokenize(source)).parse();
}
