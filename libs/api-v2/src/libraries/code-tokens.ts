import type { CodeToken } from '@mycel/markdown';

/** Ein Token, wie `Prism.tokenize` ihn liefert; Text zwischen Tokens bleibt ein String. */
export type PrismToken =
  | string
  | {
      readonly type: string;
      readonly alias?: string | readonly string[];
      readonly content: PrismToken | readonly PrismToken[];
      readonly length: number;
    };

/** Prism-Typen → Klassen, die Themes im Editor ansprechen. */
const EDITOR_CLASSES: Readonly<Record<string, string>> = {
  comment: 'cm-comment',
  prolog: 'cm-meta',
  doctype: 'cm-meta',
  keyword: 'cm-keyword',
  important: 'cm-keyword',
  atrule: 'cm-keyword',
  string: 'cm-string',
  char: 'cm-string',
  'attr-value': 'cm-string',
  regex: 'cm-string-2',
  url: 'cm-string-2',
  number: 'cm-number',
  boolean: 'cm-atom',
  constant: 'cm-atom',
  symbol: 'cm-atom',
  function: 'cm-def',
  'class-name': 'cm-type',
  builtin: 'cm-builtin',
  operator: 'cm-operator',
  punctuation: 'cm-punctuation',
  property: 'cm-property',
  tag: 'cm-tag',
  selector: 'cm-tag',
  'attr-name': 'cm-attribute',
  variable: 'cm-variable-2',
};

/**
 * Macht aus Prism-Tokens Bereiche für den Editor. Innere Tokens kommen zusätzlich zu den äußeren,
 * damit etwa Satzzeichen in einem Tag eigene Farbe bekommen.
 */
export function codeTokens(tokens: readonly PrismToken[]): CodeToken[] {
  const result: CodeToken[] = [];
  const walk = (token: PrismToken | readonly PrismToken[], from: number): number => {
    if (typeof token === 'string') return from + token.length;
    if (Array.isArray(token)) return token.reduce<number>((pos, child) => walk(child, pos), from);
    const single = token as Exclude<PrismToken, string>;
    const aliases = typeof single.alias === 'string' ? [single.alias] : (single.alias ?? []);
    const className = [single.type, ...aliases].map((name) => EDITOR_CLASSES[name]).find(Boolean);
    const to = from + single.length;
    if (className) result.push({ from, to, className });
    walk(single.content, from);
    return to;
  };
  walk(tokens, 0);
  return result;
}
