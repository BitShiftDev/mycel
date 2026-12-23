import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import type { Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap } from '@codemirror/view';
import {
  livePreview,
  mycelMarkdownLanguage,
  mycelSyntaxHighlighting,
  spellcheck,
} from '@mycel/markdown';
import type { IconRegistry } from '../icons/icon-registry';
import { lazyTableEditor } from '../table/lazy-table-editor';

/**
 * Grundausstattung eines kleinen Markdown-Editors außerhalb einer `MarkdownView`, etwa in
 * Canvas-Karten oder in Ansichten von Plugins: dieselbe Sprache und Live Preview wie in Notizen,
 * ohne Frontmatter-Editor. `icons` braucht der Tabellen-Editor für seine Griffe. Eigene Tasten gehören davor, damit sie die Standardbelegung schlagen.
 */
export function markdownEditingExtensions(icons?: IconRegistry): Extension[] {
  return [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    mycelMarkdownLanguage(),
    mycelSyntaxHighlighting(),
    livePreview(),
    spellcheck(),
    lazyTableEditor(icons),
  ];
}
