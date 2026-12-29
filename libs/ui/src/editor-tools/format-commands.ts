import { t } from '@mycel/i18n';
import {
  deviceKind,
  type CommandDefinition,
  type Disposable,
  type MarkdownView,
  type Workspace,
} from '@mycel/api-v2';
import {
  attachFiles,
  editCell,
  embedChange,
  EMBEDDABLE_FILES,
  enterText,
  focusedCell,
  formatChange,
  headingChange,
  linkChange,
  listChange,
  mathBlockChange,
  quoteChange,
  ruleChange,
  wikiLinkChange,
  type InlineFormat,
  type ListFormat,
  type ToolbarRule,
} from '@mycel/api-v2/editor-tools';
import { indentLess, indentMore, redo, undo } from '@codemirror/commands';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { CorePluginContext } from '../session/core-plugin';

export type EditorCommand = Omit<CommandDefinition, 'run' | 'isEnabled'> &
  ToolbarRule & {
    /** Was der Befehl am Text ändert, oder `run` für alles, was erst noch fragt. */
    readonly change?: (state: EditorState) => TransactionSpec;
    readonly run?: (view: EditorView) => void;
  };

const inline = (format: InlineFormat): Pick<EditorCommand, 'change' | 'isActive'> => ({
  change: (state) => formatChange(state, format),
  isActive: (status) => status.inline.has(format),
});

const list = (format: ListFormat): Pick<EditorCommand, 'change' | 'isActive' | 'isBlock'> => ({
  change: (state) => listChange(state, format),
  isActive: (status) => status.list === format,
  isBlock: true,
});

const HEADINGS: readonly EditorCommand[] = [1, 2, 3, 4, 5, 6].map((level) => ({
  id: `editor:set-heading-${level}`,
  name: t('commands.headingLevel', { level }),
  icon: 'heading',
  change: (state) => headingChange(state, level),
  isActive: (status) => status.heading === level,
  isBlock: true,
}));

/** Was am Rechner Strg+Z und Tab tun; eine Bildschirmtastatur hat beides nicht. */
const TOUCH_COMMANDS: readonly EditorCommand[] = [
  { id: 'editor:undo', name: t('mobile.undo'), icon: 'undo-2', worksInCode: true, run: undo },
  { id: 'editor:redo', name: t('mobile.redo'), icon: 'redo-2', worksInCode: true, run: redo },
  {
    id: 'editor:indent-list',
    name: t('mobile.indent'),
    icon: 'list-indent-increase',
    isBlock: true,
    worksInCode: true,
    run: indentMore,
  },
  {
    id: 'editor:unindent-list',
    name: t('mobile.outdent'),
    icon: 'list-indent-decrease',
    isBlock: true,
    worksInCode: true,
    run: indentLess,
  },
];

/**
 * IDs wie die gleichnamigen Befehle in Obsidian, damit eigene Kürzel und Plugins sie finden. Nur
 * `editor:toggle-task-list` gibt es dort nicht.
 */
export const FORMAT_COMMANDS: readonly EditorCommand[] = [
  {
    id: 'editor:toggle-bold',
    name: t('commands.bold'),
    icon: 'bold',
    hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
    ...inline('bold'),
  },
  {
    id: 'editor:toggle-italics',
    name: t('commands.italic'),
    icon: 'italic',
    hotkeys: [{ modifiers: ['Mod'], key: 'I' }],
    ...inline('italic'),
  },
  {
    id: 'editor:toggle-strikethrough',
    name: t('commands.strikethrough'),
    icon: 'strikethrough',
    ...inline('strikethrough'),
  },
  {
    id: 'editor:toggle-highlight',
    name: t('commands.highlight'),
    icon: 'highlighter',
    ...inline('highlight'),
  },
  { id: 'editor:toggle-code', name: t('commands.code'), icon: 'code', ...inline('code') },
  ...(deviceKind() === 'desktop' ? [] : TOUCH_COMMANDS),
  ...HEADINGS,
  {
    id: 'editor:set-heading-0',
    name: t('commands.noHeading'),
    icon: 'type',
    change: (state) => headingChange(state, 0),
    isBlock: true,
  },
  {
    id: 'editor:toggle-bullet-list',
    name: t('commands.bulletList'),
    icon: 'list',
    ...list('bullet'),
  },
  {
    id: 'editor:toggle-numbered-list',
    name: t('commands.numberedList'),
    icon: 'list-ordered',
    ...list('ordered'),
  },
  {
    id: 'editor:toggle-task-list',
    name: t('commands.taskList'),
    icon: 'list-todo',
    ...list('task'),
  },
  {
    id: 'editor:toggle-blockquote',
    name: t('commands.quote'),
    icon: 'quote',
    change: quoteChange,
    isActive: (status) => status.quote,
    isBlock: true,
  },
  {
    id: 'editor:insert-wikilink',
    name: t('commands.insertNoteLink'),
    icon: 'link',
    change: wikiLinkChange,
  },
  {
    id: 'editor:insert-link',
    name: t('commands.insertLink'),
    icon: 'globe',
    hotkeys: [{ modifiers: ['Mod'], key: 'K' }],
    change: linkChange,
  },
  {
    id: 'editor:attach-file',
    name: t('commands.attachFile'),
    icon: 'image-plus',
    run: chooseFiles,
  },
  {
    id: 'editor:insert-embed',
    name: t('commands.insertEmbed'),
    icon: 'image',
    change: embedChange,
  },
  {
    id: 'editor:toggle-inline-math',
    name: t('commands.inlineMath'),
    icon: 'sigma',
    ...inline('math'),
  },
  {
    id: 'editor:insert-mathblock',
    name: t('commands.mathBlock'),
    icon: 'square-sigma',
    change: mathBlockChange,
    isBlock: true,
  },
  {
    id: 'editor:insert-horizontal-rule',
    name: t('commands.insertRule'),
    icon: 'minus',
    change: ruleChange,
    isBlock: true,
  },
];

/** Fragt nach Dateien vom Rechner und bettet sie ein. */
function chooseFiles(view: EditorView): void {
  const input = view.dom.ownerDocument.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = EMBEDDABLE_FILES;
  input.addEventListener('change', () => attachFiles(view, [...(input.files ?? [])]));
  input.click();
}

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

/**
 * Meldet einen Befehl für den Text der Notiz an, in der gerade geschrieben wird; ohne `isBlock` geht
 * er auch in Tabellenzellen.
 */
export function registerEditorCommand(
  { workbench }: CorePluginContext,
  workspace: Workspace,
  { change, run, isActive: _, isBlock, worksInCode: _code, ...command }: EditorCommand,
): Disposable {
  const target = (): MarkdownView | null => {
    const { view } = workbench.activeEditor;
    if (!view?.file || view.getMode() !== 'source') return null;
    if (workspace.getMostRecentContentLeaf()?.view !== view) return null;
    if (focusedCell(view.editorView)) return isBlock ? null : view;
    return isTypingElsewhere(view) ? null : view;
  };
  return workbench.commands.register({
    ...command,
    isEnabled: () => target() !== null,
    run: () => {
      const editor = target()?.editorView;
      if (!editor) return;
      const cell = focusedCell(editor);
      if (!cell) enterText(editor);
      if (run) return run(editor);
      if (!change) return;
      if (cell) return editCell(cell, change);
      editor.dispatch(change(editor.state));
      editor.focus();
    },
  });
}

/** Alles zum Formatieren als Befehle, die üblichen mit Kürzel. */
export function registerFormatCommands(context: CorePluginContext, workspace: Workspace): void {
  for (const command of FORMAT_COMMANDS) {
    context.disposables.add(registerEditorCommand(context, workspace, command));
  }
}
