import { t } from '@mycel/i18n';

/**
 * Abfragesprache der Volltextsuche (Bauplan 5, P2: „Volltextsuche mit Operatoren“). Die Syntax
 * folgt der öffentlichen Hilfe zur Suche, damit gewohnte Abfragen und Plugins, die die Suche mit
 * einer Abfrage öffnen, gleich funktionieren:
 *
 * - Wörter nebeneinander müssen alle vorkommen, `OR` verlangt nur eins, `-` schließt aus
 * - `"genaue Phrase"`, `/regulärer Ausdruck/`, Klammern zum Gruppieren
 * - Operatoren mit Operand direkt nach dem Doppelpunkt: `file:`, `path:`, `content:`, `tag:`,
 *   `line:`, `block:`, `section:`, `task:`, `task-todo:`, `task-done:`, `match-case:`,
 *   `ignore-case:`
 * - Eigenschaften: `[status]` (vorhanden) und `[status:Entwurf]` (Wert)
 *
 * Der Parser ist eigene Arbeit; unbekannte Operatoren wie `foo:bar` bleiben gewöhnliche Wörter.
 */

/** Wo ein Begriff gesucht wird: Inhalt, Dateiname, Pfad, Tags oder eine Eigenschaft. */
export type SearchField =
  | { readonly kind: 'default' }
  | { readonly kind: 'content' }
  | { readonly kind: 'file' }
  | { readonly kind: 'path' }
  | { readonly kind: 'tag' }
  | { readonly kind: 'property'; readonly name: string };

/** Bereiche, in denen alle Begriffe eines Operanden gemeinsam vorkommen müssen. */
export type SearchRegion = 'line' | 'block' | 'section' | 'task' | 'task-todo' | 'task-done';

export type SearchNode =
  | { readonly kind: 'and'; readonly children: readonly SearchNode[] }
  | { readonly kind: 'or'; readonly children: readonly SearchNode[] }
  | { readonly kind: 'not'; readonly child: SearchNode }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'regex'; readonly source: string }
  | { readonly kind: 'field'; readonly field: SearchField; readonly child: SearchNode }
  | { readonly kind: 'region'; readonly region: SearchRegion; readonly child: SearchNode }
  | { readonly kind: 'case'; readonly matchCase: boolean; readonly child: SearchNode }
  /** `[name]`: die Eigenschaft ist gesetzt. */
  | { readonly kind: 'has-property'; readonly name: string };

/** Abfrage mit Syntaxfehler, etwa ein ungültiger regulärer Ausdruck. */
export class SearchQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchQueryError';
  }
}

const FIELD_OPERATORS: Record<string, SearchField> = {
  file: { kind: 'file' },
  path: { kind: 'path' },
  content: { kind: 'content' },
  tag: { kind: 'tag' },
};

const REGION_OPERATORS = new Set<string>([
  'line',
  'block',
  'section',
  'task',
  'task-todo',
  'task-done',
]);

const OPERATOR_PATTERN = /^([a-z]+(?:-[a-z]+)?):/;

/** Zeichen, an denen ein Wort endet. */
function endsWord(char: string): boolean {
  return /\s/.test(char) || char === '(' || char === ')' || char === '"' || char === ']';
}

function isOperator(name: string): boolean {
  return (
    name in FIELD_OPERATORS ||
    REGION_OPERATORS.has(name) ||
    name === 'match-case' ||
    name === 'ignore-case'
  );
}

function and(children: SearchNode[]): SearchNode | null {
  if (children.length === 0) return null;
  return children.length === 1 ? children[0]! : { kind: 'and', children };
}

/** Rekursiver Abstieg direkt über die Zeichen, weil Operanden ohne Leerzeichen anschließen. */
class QueryParser {
  private pos = 0;

  constructor(private readonly input: string) {}

  parse(): SearchNode | null {
    const node = this.parseOr();
    // Überzählige schließende Klammern überspringen und weiterlesen, statt abzubrechen.
    const rest: SearchNode[] = node ? [node] : [];
    while (this.pos < this.input.length) {
      this.pos++;
      const next = this.parseOr();
      if (next) rest.push(next);
    }
    return and(rest);
  }

  private parseOr(): SearchNode | null {
    const alternatives: SearchNode[] = [];
    for (;;) {
      const group = this.parseAnd();
      if (group) alternatives.push(group);
      if (!this.atKeywordOr()) break;
      this.pos += 2;
    }
    if (alternatives.length <= 1) return alternatives[0] ?? null;
    return { kind: 'or', children: alternatives };
  }

  private parseAnd(): SearchNode | null {
    const children: SearchNode[] = [];
    for (;;) {
      this.skipSpace();
      const char = this.peek();
      if (char === '' || char === ')' || char === ']' || this.atKeywordOr()) break;
      const node = this.parseUnary();
      if (node) children.push(node);
    }
    return and(children);
  }

  private parseUnary(): SearchNode | null {
    const next = this.input.charAt(this.pos + 1);
    if (this.peek() === '-' && next !== '' && !/\s/.test(next) && next !== ')' && next !== ']') {
      this.pos++;
      const child = this.parseUnary();
      return child ? { kind: 'not', child } : null;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): SearchNode | null {
    const char = this.peek();
    if (char === '(') return this.parseGroup();
    if (char === '"') return this.parsePhrase();
    if (char === '[') return this.parseProperty();
    if (char === '/') {
      const regex = this.parseRegex();
      if (regex) return regex;
    }
    const operator = OPERATOR_PATTERN.exec(this.input.slice(this.pos));
    if (operator && isOperator(operator[1]!)) {
      const start = this.pos;
      this.pos += operator[0].length;
      const operand = this.atOperandStart() ? this.parsePrimary() : null;
      if (operand) return this.applyOperator(operator[1]!, operand);
      // Operator ohne Operand: als gewöhnliches Wort lesen.
      this.pos = start;
    }
    return this.parseWord();
  }

  private applyOperator(name: string, child: SearchNode): SearchNode {
    if (name === 'match-case' || name === 'ignore-case') {
      return { kind: 'case', matchCase: name === 'match-case', child };
    }
    const field = FIELD_OPERATORS[name];
    if (field) return { kind: 'field', field, child };
    return { kind: 'region', region: name as SearchRegion, child };
  }

  private parseGroup(): SearchNode | null {
    this.pos++;
    const node = this.parseOr();
    if (this.peek() === ')') this.pos++;
    return node;
  }

  private parsePhrase(): SearchNode | null {
    this.pos++;
    let value = '';
    while (this.pos < this.input.length) {
      const char = this.input.charAt(this.pos++);
      if (char === '"') break;
      if (char === '\\' && this.pos < this.input.length) {
        value += this.input.charAt(this.pos++);
        continue;
      }
      value += char;
    }
    return value === '' ? null : { kind: 'text', value };
  }

  /** `/…/` nur, wenn ein schließender Schrägstrich folgt; sonst ist `/` Teil eines Worts. */
  private parseRegex(): SearchNode | null {
    let end = this.pos + 1;
    while (end < this.input.length) {
      const char = this.input.charAt(end);
      if (char === '\\') end += 2;
      else if (char === '/') break;
      else end++;
    }
    if (end >= this.input.length || end === this.pos + 1) return null;
    const source = this.input.slice(this.pos + 1, end);
    try {
      new RegExp(source, 'u');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new SearchQueryError(t('search.invalidExpression', { source, reason }));
    }
    this.pos = end + 1;
    return { kind: 'regex', source };
  }

  /** `[name]` oder `[name:wert]`; der Wert ist selbst eine Abfrage, etwa `[status:a OR b]`. */
  private parseProperty(): SearchNode | null {
    this.pos++;
    const colon = this.input.indexOf(':', this.pos);
    const close = this.input.indexOf(']', this.pos);
    const nameEnd = colon !== -1 && (close === -1 || colon < close) ? colon : close;
    const name = this.input.slice(this.pos, nameEnd === -1 ? undefined : nameEnd).trim();
    if (nameEnd === -1) {
      this.pos = this.input.length;
    } else {
      this.pos = nameEnd;
    }
    let value: SearchNode | null = null;
    if (this.peek() === ':') {
      this.pos++;
      value = this.parseOr();
    }
    if (this.peek() === ']') this.pos++;
    if (name === '') return value;
    if (!value) return { kind: 'has-property', name };
    return { kind: 'field', field: { kind: 'property', name }, child: value };
  }

  private parseWord(): SearchNode | null {
    const start = this.pos;
    while (this.pos < this.input.length && !endsWord(this.peek())) this.pos++;
    if (this.pos === start) {
      // Einzelnes Zeichen, das kein Wort beginnen kann (etwa `"` am Ende): überspringen.
      this.pos++;
      return null;
    }
    return { kind: 'text', value: this.input.slice(start, this.pos) };
  }

  private atOperandStart(): boolean {
    const char = this.peek();
    return char !== '' && !/\s/.test(char) && char !== ')' && char !== ']';
  }

  /** `OR` als eigenes Wort, nur in Großbuchstaben. */
  private atKeywordOr(): boolean {
    this.skipSpace();
    if (!this.input.startsWith('OR', this.pos)) return false;
    const after = this.input.charAt(this.pos + 2);
    const before = this.pos === 0 ? ' ' : this.input.charAt(this.pos - 1);
    return /\s/.test(before) && (after === '' || /\s/.test(after) || after === '(');
  }

  private skipSpace(): void {
    while (/\s/.test(this.peek())) this.pos++;
  }

  private peek(): string {
    return this.input.charAt(this.pos);
  }
}

/**
 * Liest eine Suchabfrage. Liefert `null` für eine leere Abfrage und wirft
 * {@link SearchQueryError} bei einem ungültigen regulären Ausdruck.
 */
export function parseSearchQuery(query: string): SearchNode | null {
  return new QueryParser(query).parse();
}
