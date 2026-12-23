import type { MarkdownView, Workspace } from '@mycel/api-v2';
import { formatToolbar, type ToolbarItem, type ToolbarRule } from '@mycel/api-v2/editor-tools';
import type { Extension } from '@codemirror/state';
import { t } from '@mycel/i18n';
import type { CorePluginContext } from '../session/core-plugin';
import { FORMAT_COMMANDS } from './format-commands';

const TABLE = 'editor:insert-table';

const ITEMS: readonly ToolbarItem[] = [
  { command: 'editor:toggle-bold' },
  { command: 'editor:toggle-italics' },
  { command: 'editor:toggle-strikethrough' },
  { command: 'editor:toggle-highlight' },
  { command: 'editor:toggle-code' },
  'separator',
  {
    label: t('editor.heading'),
    icon: 'heading',
    commands: [1, 2, 3, 4, 5, 6, 0].map((level) => `editor:set-heading-${level}`),
  },
  { command: 'editor:toggle-bullet-list' },
  { command: 'editor:toggle-numbered-list' },
  { command: 'editor:toggle-task-list' },
  { command: 'editor:toggle-blockquote' },
  'separator',
  {
    label: t('editor.toolbarLink'),
    icon: 'link',
    commands: ['editor:insert-wikilink', 'editor:insert-link'],
  },
  {
    label: t('editor.toolbarImage'),
    icon: 'image',
    commands: ['editor:attach-file', 'editor:insert-embed'],
  },
  { command: TABLE },
  {
    label: t('editor.toolbarFormula'),
    icon: 'sigma',
    commands: ['editor:toggle-inline-math', 'editor:insert-mathblock'],
  },
  { command: 'editor:insert-horizontal-rule' },
];

const RULES: ReadonlyMap<string, ToolbarRule> = new Map<string, ToolbarRule>([
  ...FORMAT_COMMANDS.map((command) => [command.id, command] as const),
  [TABLE, { isBlock: true }],
]);

/** Die Formatierungsleiste für jede Notiz; die Befehle dahinter müssen schon angemeldet sein. */
export function installFormatToolbar(
  { workbench, disposables }: CorePluginContext,
  workspace: Workspace,
): void {
  const { commands, icons, editorExtensions } = workbench;
  // Jede Anmeldung baut die Erweiterungen aller Notizen neu; dieselbe behält ihre Leiste.
  const known = new WeakMap<MarkdownView, Extension>();
  disposables.add(
    editorExtensions.register((view) => {
      const extension =
        known.get(view) ??
        formatToolbar(view, {
          commands,
          icons,
          items: ITEMS,
          rules: RULES,
          activate: ({ leaf }) => workspace.setActiveLeaf(leaf),
        });
      known.set(view, extension);
      return extension;
    }),
  );
}
