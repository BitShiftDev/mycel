import { NodeProp } from '@lezer/common';
import type { MarkdownConfig } from '@lezer/markdown';

/**
 * Token-Klassen am Syntaxbaum, wie Plugins sie über `tokenClassNodeProp` aus
 * `@codemirror/language` abfragen (Dataview, Code Styler, Iconize, Memos …). In Obsidian trägt
 * jeder Knoten der Markdown-Grammatik dort Klassen wie `inline-code`.
 *
 * Mycel setzt bisher nur `inline-code`, daran erkennt Dataview seine Abfragen im Text. An allen
 * übrigen Knoten bekommen Plugins `undefined` und finden keine Token.
 */
export const tokenClassNodeProp = new NodeProp<string>();

/** Der Inhalt von Inline-Code ohne die Backticks davor und dahinter. */
const INLINE_CODE_CONTENT = 'InlineCodeContent';
const BACKTICK = 96;

/**
 * Inline-Code mit einem eigenen Knoten für den Inhalt, denn Plugins erwarten die Token-Klasse dort
 * und rechnen die Backticks selbst dazu. Nur im Editor: Index und Leseansicht brauchen ihn nicht.
 * Die Regeln für Anfang und Ende sind die von CommonMark, wie in der Grammatik darunter.
 */
export const inlineCodeTokens: MarkdownConfig = {
  defineNodes: [{ name: INLINE_CODE_CONTENT }],
  props: [tokenClassNodeProp.add({ [INLINE_CODE_CONTENT]: 'inline-code' })],
  parseInline: [
    {
      // Gleicher Name: ersetzt den Parser von CommonMark.
      name: 'InlineCode',
      parse(cx, next, start) {
        if (next !== BACKTICK || cx.char(start - 1) === BACKTICK) return -1;
        let open = start + 1;
        while (open < cx.end && cx.char(open) === BACKTICK) open++;
        const size = open - start;
        let run = 0;
        for (let pos = open; pos < cx.end; pos++) {
          run = cx.char(pos) === BACKTICK ? run + 1 : 0;
          if (run !== size || cx.char(pos + 1) === BACKTICK) continue;
          const close = pos + 1 - size;
          return cx.addElement(
            cx.elt('InlineCode', start, pos + 1, [
              cx.elt('CodeMark', start, open),
              cx.elt(INLINE_CODE_CONTENT, open, close),
              cx.elt('CodeMark', close, pos + 1),
            ]),
          );
        }
        return -1;
      },
    },
  ],
};
