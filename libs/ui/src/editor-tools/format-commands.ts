import { t } from '@mycel/i18n';
import { type CommandDefinition, type MarkdownView, type Workspace } from '@mycel/api-v2';
import { insertLink, insertWikiLink, toggleFormat } from '@mycel/api-v2/editor-tools';
import type { CorePluginContext } from '../session/core-plugin';

type EditorCommand = Omit<CommandDefinition, 'run' | 'isEnabled'> & {
  readonly edit: (view: MarkdownView['editorView']) => void;
};

/** IDs wie die gleichnamigen Befehle in Obsidian, damit eigene Kürzel und Plugins sie finden. */
const COMMANDS: readonly EditorCommand[] = [
  {
    id: 'editor:toggle-bold',
    name: t('commands.bold'),
    icon: 'bold',
    hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
    edit: (view) => toggleFormat(view, 'bold'),
  },
  {
    id: 'editor:toggle-italics',
    name: t('commands.italic'),
    icon: 'italic',
    hotkeys: [{ modifiers: ['Mod'], key: 'I' }],
    edit: (view) => toggleFormat(view, 'italic'),
  },
  {
    id: 'editor:toggle-highlight',
    name: t('commands.highlight'),
    icon: 'highlighter',
    edit: (view) => toggleFormat(view, 'highlight'),
  },
  {
    id: 'editor:insert-link',
    name: t('commands.insertLink'),
    icon: 'link',
    hotkeys: [{ modifiers: ['Mod'], key: 'K' }],
    edit: insertLink,
  },
  {
    id: 'editor:insert-wikilink',
    name: t('commands.insertNoteLink'),
    icon: 'link',
    edit: insertWikiLink,
  },
];

/**
 * Ob gerade woanders als im Text getippt wird, etwa in einer Tabellenzelle, einer Eigenschaft oder
 * der Suchleiste. Ein Dialog wie die Befehlspalette gibt den Fokus an die Notiz zurück.
 */
function isTypingElsewhere(view: MarkdownView): boolean {
  const { contentDOM } = view.editorView;
  const focused = contentDOM.ownerDocument.activeElement;
  if (!focused || focused === contentDOM || focused.closest('.modal-container')) return false;
  return focused.matches('input, textarea, select') || (focused as HTMLElement).isContentEditable;
}

/** Fett, Kursiv, Markieren und Links als Befehle mit den üblichen Kürzeln. */
export function registerFormatCommands(
  { workbench, disposables }: CorePluginContext,
  workspace: Workspace,
): void {
  const target = (): MarkdownView | null => {
    const { view } = workbench.activeEditor;
    if (!view?.file || view.getMode() !== 'source') return null;
    return workspace.getMostRecentContentLeaf()?.view === view && !isTypingElsewhere(view)
      ? view
      : null;
  };
  for (const { edit, ...command } of COMMANDS) {
    disposables.add(
      workbench.commands.register({
        ...command,
        isEnabled: () => target() !== null,
        run: () => {
          const view = target();
          if (view) edit(view.editorView);
        },
      }),
    );
  }
}
