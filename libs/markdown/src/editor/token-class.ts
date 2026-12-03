import { NodeProp } from '@lezer/common';

/**
 * Token-Klassen am Syntaxbaum, wie Plugins sie über `tokenClassNodeProp` aus
 * `@codemirror/language` abfragen (Dataview, Code Styler, Iconize, Memos …). In Obsidian trägt
 * jeder Knoten der Markdown-Grammatik dort Klassen wie `inline-code`.
 *
 * Mycels Grammatik setzt die Eigenschaft noch nicht; Plugins bekommen `undefined` und finden keine
 * Token. Die Abbildung der eigenen Knotennamen auf diese Klassen ist ein eigener Schritt.
 */
export const tokenClassNodeProp = new NodeProp<string>();
