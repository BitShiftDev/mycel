import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { tags as t } from '@lezer/highlight';
import { mycelTags } from '../syntax/mycel-syntax';

/**
 * Ordnet Syntax-Tags CSS-Klassen zu, ohne Farben. Die Klassennamen sind die, die Themes im
 * Editor ansprechen (`.cm-header-1`, `.cm-strong`, `.cm-hashtag` …); Farben setzt das Stylesheet
 * der App über Rollen (Bauplan 6.3 und 7, Farbrollen).
 */
export const mycelHighlightStyle = HighlightStyle.define([
  { tag: t.heading1, class: 'cm-header cm-header-1' },
  { tag: t.heading2, class: 'cm-header cm-header-2' },
  { tag: t.heading3, class: 'cm-header cm-header-3' },
  { tag: t.heading4, class: 'cm-header cm-header-4' },
  { tag: t.heading5, class: 'cm-header cm-header-5' },
  { tag: t.heading6, class: 'cm-header cm-header-6' },
  { tag: t.strong, class: 'cm-strong' },
  { tag: t.emphasis, class: 'cm-em' },
  { tag: t.strikethrough, class: 'cm-strikethrough' },
  { tag: mycelTags.highlight, class: 'cm-highlight' },
  { tag: t.monospace, class: 'cm-inline-code' },
  { tag: mycelTags.internalLink, class: 'cm-hmd-internal-link' },
  { tag: mycelTags.embed, class: 'cm-hmd-internal-link cm-hmd-embed' },
  { tag: t.link, class: 'cm-link' },
  { tag: t.url, class: 'cm-url' },
  { tag: mycelTags.hashtag, class: 'cm-hashtag' },
  { tag: mycelTags.footnote, class: 'cm-footref' },
  { tag: mycelTags.math, class: 'cm-math' },
  { tag: t.comment, class: 'cm-comment' },
  { tag: t.quote, class: 'cm-quote' },
  { tag: mycelTags.frontmatter, class: 'cm-hmd-frontmatter' },
  { tag: t.contentSeparator, class: 'cm-hr' },
  { tag: t.processingInstruction, class: 'cm-formatting' },
]);

export function mycelSyntaxHighlighting(): Extension {
  return syntaxHighlighting(mycelHighlightStyle);
}
