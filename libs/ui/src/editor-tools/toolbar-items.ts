import {
  deviceKind,
  type CommandRegistry,
  type Disposable,
  type MarkdownView,
  type Workspace,
} from '@mycel/api-v2';
import {
  formatToolbar,
  isBlockSnippet,
  isSnippetSet,
  snippetChange,
  type ToolbarItem,
  type ToolbarRule,
} from '@mycel/api-v2/editor-tools';
import type { Extension } from '@codemirror/state';
import { t } from '@mycel/i18n';
import type { CorePluginContext } from '../session/core-plugin';
import { FORMAT_COMMANDS, registerEditorCommand } from './format-commands';
import {
  SEPARATOR,
  visibleEntries,
  type Snippet,
  type ToolbarEntry,
  type ToolbarSettingsStore,
} from './toolbar-settings';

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

function itemOf({ id, command }: ToolbarEntry): ToolbarItem {
  if (id === SEPARATOR) return id;
  return MENUS[id] ?? { command: id, ...(command?.icon ? { icon: command.icon } : {}) };
}

/** Ob es den Knopf im offenen Vault gibt; Befehle von Plugins kommen und gehen mit ihnen. */
export function isAvailable({ id }: ToolbarEntry, commands: CommandRegistry): boolean {
  return id === SEPARATOR || id in MENUS || commands.get(id) !== undefined;
}

/**
 * Auf dem Handy liegt die Leiste über der Tastatur und bringt mit, was dieser fehlt: Rückgängig
 * vorn, Einrücken hinten, damit die eingestellten Knöpfe ohne Wischen zu sehen sind.
 */
const forTouch = (items: readonly ToolbarItem[]): ToolbarItem[] => [
  { command: 'editor:undo' },
  { command: 'editor:redo' },
  'separator',
  ...items,
  'separator',
  { command: 'editor:unindent-list' },
  { command: 'editor:indent-list' },
];

/** Wie ein Knopf in den Einstellungen heißt und aussieht. */
export interface ButtonLook {
  readonly name: string;
  readonly icon: string;
  readonly hasMenu: boolean;
}

export function describeButton(
  { id, command: chosen, snippet }: ToolbarEntry,
  commands: CommandRegistry,
): ButtonLook {
  const menu = MENUS[id];
  if (menu) return { name: menu.label, icon: menu.icon, hasMenu: true };
  const command = commands.get(id);
  return {
    name: snippet?.name ?? command?.name ?? chosen?.name ?? id,
    icon: snippet?.icon ?? chosen?.icon ?? command?.icon ?? 'square',
    hasMenu: false,
  };
}

const RULES: ReadonlyMap<string, ToolbarRule> = new Map<string, ToolbarRule>([
  ...FORMAT_COMMANDS.map((command) => [command.id, command] as const),
  [TABLE, { isBlock: true }],
]);

/** Ein Baustein kann auch LaTeX oder Quelltext sein, deshalb geht er in Formeln und Code. */
function ruleOf(snippet: Snippet): ToolbarRule {
  return {
    isBlock: isBlockSnippet(snippet),
    worksInCode: true,
    // Mit nur einer Seite fügt er jedes Mal ein und ist nie gedrückt.
    ...(snippet.before && snippet.after
      ? { isActive: (_status, state) => isSnippetSet(state, snippet) }
      : {}),
  };
}

/** Hält für jeden Baustein aus den Einstellungen einen Befehl angemeldet, auch für ausgeblendete. */
function syncSnippetCommands(
  context: CorePluginContext,
  workspace: Workspace,
  store: ToolbarSettingsStore,
): void {
  const { disposables } = context;
  const registered = new Map<string, { snippet: Snippet; registration: Disposable }>();
  const sync = () => {
    const wanted = new Map(
      store.settings.entries.flatMap(({ id, snippet }) =>
        snippet ? [[id, snippet] as const] : [],
      ),
    );
    for (const [id, { snippet, registration }] of registered) {
      if (wanted.get(id) === snippet) continue;
      registration.dispose();
      registered.delete(id);
    }
    for (const [id, snippet] of wanted) {
      if (registered.has(id)) continue;
      const registration = registerEditorCommand(context, workspace, {
        id,
        name: snippet.name,
        icon: snippet.icon,
        isBlock: isBlockSnippet(snippet),
        change: (state) => snippetChange(state, snippet),
      });
      registered.set(id, { snippet, registration });
    }
  };
  sync();
  disposables.add(store.onChange(sync));
  disposables.add(() => {
    for (const { registration } of registered.values()) registration.dispose();
  });
}

/**
 * Die Formatierungsleiste für jede Notiz, so wie sie eingestellt ist; die Befehle dahinter müssen
 * schon angemeldet sein.
 */
export function installFormatToolbar(
  context: CorePluginContext,
  workspace: Workspace,
  store: ToolbarSettingsStore,
): void {
  const { workbench, disposables } = context;
  const { commands, icons, editorExtensions } = workbench;
  syncSnippetCommands(context, workspace, store);
  // Jede Anmeldung baut die Erweiterungen aller Notizen neu; dieselbe behält ihre Leiste.
  const isPhone = deviceKind() === 'phone';
  let known = new WeakMap<MarkdownView, Extension>();
  const build = (view: MarkdownView): Extension => {
    const { isEnabled, position, entries } = store.settings;
    const shown = visibleEntries(entries.filter((entry) => isAvailable(entry, commands)));
    if (!isEnabled || shown.length === 0) return [];
    return formatToolbar(view, {
      position: isPhone ? 'bottom' : position,
      isAboveKeyboard: isPhone,
      commands,
      icons,
      items: isPhone ? forTouch(shown.map(itemOf)) : shown.map(itemOf),
      rules: new Map([
        ...RULES,
        ...shown.flatMap(({ id, snippet }) => (snippet ? [[id, ruleOf(snippet)] as const] : [])),
      ]),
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
  /** Die gewählten Befehle, die es gerade gibt; Plugins laden erst nach der Leiste. */
  const chosenCommands = () =>
    JSON.stringify(
      store.settings.entries.map(({ id, command }) => command && commands.get(id)?.name),
    );
  let chosen = chosenCommands();
  const rebuild = () => {
    chosen = chosenCommands();
    known = new WeakMap();
    editorExtensions.refresh();
  };
  disposables.add(store.onChange(rebuild));
  disposables.add(
    commands.onChange(() => {
      if (chosenCommands() !== chosen) rebuild();
    }),
  );
}
