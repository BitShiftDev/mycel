/**
 * @mycel/markdown: Markdown-Dialekt als `@lezer/markdown`-Grammatik mit eigenen Erweiterungen
 * (Wiki-Links, Embeds, Block-IDs, Callouts, Tags, Kommentare, Hervorhebung, Mathe) und
 * Leseansicht-Renderer.
 *
 * Ein Parser, zwei Ausgaben (Bauplan 7): Editor, Index im Worker und Leseansicht nutzen
 * dieselbe Grammatik. Ohne Angular, ohne Node.
 */
export { buildLivePreview, livePreview, type DocRange } from './editor/live-preview';
export { extractMetadata } from './metadata/extract-metadata';
export { mycelHighlightStyle, mycelSyntaxHighlighting } from './editor/markdown-highlight';
export {
  buildSpellcheckExclusions,
  isSpellcheckEnabled,
  setSpellcheck,
  setSpellcheckEverywhere,
  spellcheck,
} from './editor/spellcheck';
// Pfeile und Befehle des Faltens (`fold-indicators.ts`) bleiben draußen, sie laden nach.
export {
  folding,
  foldInfoEffects,
  foldInfoOf,
  foldsChanged,
  loadFoldCommands,
  type FoldInfo,
  type FoldRange,
} from './editor/folding';
export { clickableTokenAt, type ClickableToken } from './editor/clickable-token-at';
export { internalLinkAt } from './editor/internal-link-at';
export { mycelMarkdownLanguage } from './editor/markdown-language';
export { tokenClassNodeProp } from './editor/token-class';
export {
  Footnotes,
  Frontmatter,
  Hashtags,
  HiddenComments,
  Highlights,
  MathSyntax,
  mycelMarkdown,
  MycelNode,
  mycelParser,
  mycelSyntax,
  mycelTags,
  Tasks,
  WikiLinks,
} from './syntax/mycel-syntax';
export {
  MarkdownDocument,
  type MarkdownDocumentOptions,
  type MarkdownSection,
  type ReadingSectionType,
  type RenderSectionOptions,
} from './render/markdown-document';
export { sanitizeSvg, sanitizeToFragment, sanitizeToHtml } from './render/sanitize';
export { mathSource } from './syntax/math-source';
export {
  buildBlockPreviews,
  buildCodeTokens,
  richPreview,
  type CodeToken,
  type RichRenderer,
} from './editor/rich-preview';
export { sectionTypeOf, type SectionType } from './syntax/section-types';
export {
  getFrontMatterInfo,
  parseYaml,
  stringifyYaml,
  updateFrontMatter,
  updateYamlValue,
  type FrontMatterInfo,
} from './frontmatter/frontmatter';
