import { commonmarkLanguage, markdown } from '@codemirror/lang-markdown';
import type { LanguageSupport } from '@codemirror/language';
import { GFM } from '@lezer/markdown';
import { mycelSyntax } from '../syntax/mycel-syntax';
import { inlineCodeTokens } from './token-class';

/**
 * Markdown-Sprache für CodeMirror mit derselben Grammatik wie Index und Leseansicht (Bauplan 7,
 * „Ein Parser, zwei Ausgaben“).
 *
 * Basis ist CommonMark plus GFM, nicht `markdownLanguage`: Dessen Hoch- und Tiefstellung mit `^`
 * und `~` gehört nicht zum Dialekt, und `^` steht dort für Block-IDs.
 */
export function mycelMarkdownLanguage(): LanguageSupport {
  return markdown({
    base: commonmarkLanguage,
    extensions: [GFM, mycelSyntax, inlineCodeTokens],
    // Enter setzt Listen und Zitate fort, Rücktaste entfernt leere Listenzeichen.
    addKeymap: true,
  });
}
