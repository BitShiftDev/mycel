import type { CommandRegistry, MarkdownView, Workspace } from '@mycel/api-v2';
import { formatToolbar, type ToolbarItem, type ToolbarRule } from '@mycel/api-v2/editor-tools';
import type { Extension } from '@codemirror/state';
import { t } from '@mycel/i18n';
import type { CorePluginContext } from '../session/core-plugin';
import { FORMAT_COMMANDS } from './format-commands';
import { SEPARATOR, visibleIds, type ToolbarSettingsStore } from './toolbar-settings';

const TABLE = 'editor:insert-table';

/** Knöpfe mit Menü; jeder andere Knopf ist der Befehl, dessen ID er trägt. */
const MENUS: Readonly<Record<string, Exclude<ToolbarItem, 'separator' | { command: string }>>> = {
  heading: {
    label: t('editor.heading'),
    icon: 'heading',
    commands: [1, 2, 3, 4, 5, 6, 0].map((level) => `editor:set-heading-${level}`),
  },
  link: {
    label: t('editor.toolbarLink'),
    icon: 'link',
    commands: ['editor:insert-wikilink', 'editor:insert-link'],
  },
  image: {
    label: t('editor.toolbarImage'),
    icon: 'image',
    commands: ['editor:attach-file', 'editor:insert-embed'],
  },
  formula: {
    label: t('editor.toolbarFormula'),
    icon: 'sigma',
    commands: ['editor:toggle-inline-math', 'editor:insert-mathblock'],
  },
};

function itemOf(id: string): ToolbarItem {
  return id === SEPARATOR ? id : (MENUS[id] ?? { command: id });
}

/** Wie ein Knopf in den Einstellungen heißt und aussieht. */
export interface ButtonLook {
  readonly name: string;
  readonly icon: string;
  readonly hasMenu: boolean;
}

/** `null`, wenn es den Befehl hinter dem Knopf nicht gibt. */
export function describeButton(id: string, commands: CommandRegistry): ButtonLook | null {
  const menu = MENUS[id];
  if (menu) return { name: menu.label, icon: menu.icon, hasMenu: true };
  const command = commands.get(id);
  return command ? { name: command.name, icon: command.icon ?? 'square', hasMenu: false } : null;
}

const RULES: ReadonlyMap<string, ToolbarRule> = new Map<string, ToolbarRule>([
  ...FORMAT_COMMANDS.map((command) => [command.id, command] as const),
  [TABLE, { isBlock: true }],
]);

/**
 * Die Formatierungsleiste für jede Notiz, so wie sie eingestellt ist; die Befehle dahinter müssen
 * schon angemeldet sein.
 */
export function installFormatToolbar(
  { workbench, disposables }: CorePluginContext,
  workspace: Workspace,
  store: ToolbarSettingsStore,
): void {
  const { commands, icons, editorExtensions } = workbench;
  // Jede Anmeldung baut die Erweiterungen aller Notizen neu; dieselbe behält ihre Leiste.
  let known = new WeakMap<MarkdownView, Extension>();
  const build = (view: MarkdownView): Extension => {
    const { isEnabled, position, entries } = store.settings;
    const ids = visibleIds(entries);
    if (!isEnabled || ids.length === 0) return [];
    return formatToolbar(view, {
      position,
      commands,
      icons,
      items: ids.map(itemOf),
      rules: RULES,
      activate: ({ leaf }) => workspace.setActiveLeaf(leaf),
    });
  };
  disposables.add(
    editorExtensions.register((view) => {
      const extension = known.get(view) ?? build(view);
      known.set(view, extension);
      return extension;
    }),
  );
  disposables.add(
    store.onChange(() => {
      known = new WeakMap();
      editorExtensions.refresh();
    }),
  );
}
