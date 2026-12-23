import { t } from '@mycel/i18n';
import { type CommandDefinition, type MarkdownView, type Workspace } from '@mycel/api-v2';
import {
  editCell,
  focusedCell,
  formatChange,
  linkChange,
  wikiLinkChange,
} from '@mycel/api-v2/editor-tools';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import type { CorePluginContext } from '../session/core-plugin';

type EditorCommand = Omit<CommandDefinition, 'run' | 'isEnabled'> & {
  readonly change: (state: EditorState) => TransactionSpec;
};

/** IDs wie die gleichnamigen Befehle in Obsidian, damit eigene Kürzel und Plugins sie finden. */
const COMMANDS: readonly EditorCommand[] = [
  {
    id: 'editor:toggle-bold',
    name: t('commands.bold'),
    icon: 'bold',
    hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
    change: (state) => formatChange(state, 'bold'),
  },
  {
    id: 'editor:toggle-italics',
    name: t('commands.italic'),
    icon: 'italic',
    hotkeys: [{ modifiers: ['Mod'], key: 'I' }],
    change: (state) => formatChange(state, 'italic'),
  },
  {
    id: 'editor:toggle-highlight',
    name: t('commands.highlight'),
    icon: 'highlighter',
    change: (state) => formatChange(state, 'highlight'),
  },
  {
    id: 'editor:insert-link',
    name: t('commands.insertLink'),
    icon: 'link',
    hotkeys: [{ modifiers: ['Mod'], key: 'K' }],
    change: linkChange,
  },
  {
    id: 'editor:insert-wikilink',
    name: t('commands.insertNoteLink'),
    icon: 'link',
    change: wikiLinkChange,
  },
];

/**
 * Ob gerade woanders als im Text getippt wird, etwa in einer Eigenschaft oder der
 * Suchleiste. Ein Dialog wie die Befehlspalette gibt den Fokus an die Notiz zurück.
 */
function isTypingElsewhere(view: MarkdownView): boolean {
  const { contentDOM } = view.editorView;
  const focused = contentDOM.ownerDocument.activeElement;
  if (!focused || focused === contentDOM || focused.closest('.modal-container')) return false;
  return focused.matches('input, textarea, select') || (focused as HTMLElement).isContentEditable;
}

/** Fett, Kursiv, Markieren und Links als Befehle mit den üblichen Kürzeln, auch in Tabellenzellen. */
export function registerFormatCommands(
  { workbench, disposables }: CorePluginContext,
  workspace: Workspace,
): void {
  const target = (): MarkdownView | null => {
    const { view } = workbench.activeEditor;
    if (!view?.file || view.getMode() !== 'source') return null;
    if (workspace.getMostRecentContentLeaf()?.view !== view) return null;
    return focusedCell(view.editorView) || !isTypingElsewhere(view) ? view : null;
  };
  for (const { change, ...command } of COMMANDS) {
    disposables.add(
      workbench.commands.register({
        ...command,
        isEnabled: () => target() !== null,
        run: () => {
          const editor = target()?.editorView;
          if (!editor) return;
          const cell = focusedCell(editor);
          if (cell) return editCell(cell, change);
          editor.dispatch(change(editor.state));
          editor.focus();
        },
      }),
    );
  }
}
