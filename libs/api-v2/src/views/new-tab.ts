import type { Vault } from '@mycel/core';
import type { CommandRegistry } from '../commands/command-registry';
import { focusEditor } from '../editor/focus-editor';
import { availableChildPath } from '../file-explorer/entry-names';
import { formatHotkey } from '../keymap/hotkey';
import { toDisposable } from '../lifecycle/disposable';
import { createMascot, prefersReducedMotion, setMascotPose } from '../mascot/mascot';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { EmptyViewContent } from './builtin-views';

/** Ein Befehl als Einstieg im leeren Tab, etwa „Datei suchen …“. */
export interface NewTabCommand {
  readonly commandId: string;
  readonly label: string;
}

export interface NewTabOptions {
  readonly vault: Vault;
  readonly commands: CommandRegistry;
  /** Für die Anzeige der Kürzel (`⌘O` statt `Strg+O`). */
  readonly isMac: boolean;
  /** Einstiege nach „Neue Notiz“; Befehle, die es nicht gibt, fehlen. */
  readonly actions: readonly NewTabCommand[];
  readonly onError: (error: unknown) => void;
  /**
   * Der Vault ist eben angelegt worden. Solange er leer ist, freut sich Myko, statt zu schlafen;
   * mit der ersten Datei ist das vorbei, auch wenn der Vault später wieder leer wird.
   */
  readonly freshVault?: boolean;
}

/** Was der leere Tab zeigt: frisch angelegter Vault, leerer Vault oder einer mit Dateien. */
export type NewTabState = 'fresh' | 'empty' | 'files';

const NEW_TAB_POSES = { fresh: 'freude', empty: 'schlaeft', files: 'ruhig' } as const;

/** Text des leeren Tabs je nach {@link NewTabState}. */
export function newTabText(state: NewTabState): { readonly title: string; readonly hint: string } {
  switch (state) {
    case 'fresh':
      return {
        title: 'Der Vault ist angelegt.',
        hint: 'Jede Notiz wird eine Markdown-Datei im Vault-Ordner.',
      };
    case 'empty':
      return {
        title: 'Der Vault ist noch leer.',
        hint: 'Jede Notiz wird eine Markdown-Datei im Vault-Ordner.',
      };
    case 'files':
      return {
        title: 'Keine Datei geöffnet.',
        hint: 'Leg eine Notiz an oder öffne eine vorhandene.',
      };
  }
}

/**
 * Inhalt eines leeren Tabs (Bauplan 1, Grundsatz 5: sichtbar statt versteckt). Wo sonst nur
 * „Keine Datei geöffnet.“ stünde, stehen die Wege weiter als Knöpfe mit ihrem Kürzel, damit man
 * sie nicht kennen muss, und Myko: ruhig, schlafend, solange der Vault leer ist, und fröhlich,
 * wenn er eben angelegt wurde (`docs/maskottchen/README.md`). „Neue Notiz“ legt die Notiz im Stamm an und öffnet sie in
 * genau diesem Tab, statt einen weiteren aufzumachen.
 *
 * Reines DOM. Die Klassen `empty-state-container`, `-title`, `-action-list` und `-action` sind
 * die, die Themes für leere Tabs gestalten.
 */
export function createNewTabContent(options: NewTabOptions): EmptyViewContent {
  // Gilt für alle leeren Tabs zusammen: Mit der ersten Datei ist der Vault nicht mehr neu.
  let fresh = options.freshVault ?? false;
  return (contentEl, leaf) => {
    const document = contentEl.ownerDocument;
    const rootEl = document.createElement('div');
    rootEl.className = 'empty-state mycel-new-tab';
    const containerEl = document.createElement('div');
    containerEl.className = 'empty-state-container';
    const mascotEl = createMascot(document, { pose: 'ruhig', scale: 3 });
    const titleEl = document.createElement('div');
    titleEl.className = 'empty-state-title';
    const hintEl = document.createElement('p');
    hintEl.className = 'mycel-new-tab-hint';
    const listEl = document.createElement('div');
    listEl.className = 'empty-state-action-list';

    listEl.append(
      actionButton(
        document,
        'Neue Notiz',
        null,
        () => void createNote(options.vault, leaf).catch(options.onError),
      ),
    );
    for (const action of options.actions) {
      const command = options.commands.get(action.commandId);
      if (!command) continue;
      const hotkey = options.commands.hotkeysOf(command.id)[0];
      listEl.append(
        actionButton(
          document,
          action.label,
          hotkey ? formatHotkey(hotkey, options.isMac) : null,
          () => options.commands.execute(action.commandId),
        ),
      );
    }
    listEl.append(actionButton(document, 'Tab schließen', null, () => leaf.detach()));

    containerEl.append(mascotEl, titleEl, hintEl, listEl);
    rootEl.append(containerEl);
    contentEl.append(rootEl);

    let shown: NewTabState | null = null;
    const update = (): void => {
      const empty = options.vault.files().length === 0;
      if (!empty) fresh = false;
      const state: NewTabState = !empty ? 'files' : fresh ? 'fresh' : 'empty';
      if (state === shown) return;
      shown = state;
      const text = newTabText(state);
      titleEl.textContent = text.title;
      hintEl.textContent = text.hint;
      setMascotPose(mascotEl, {
        pose: NEW_TAB_POSES[state],
        scale: 3,
        animate: !prefersReducedMotion(document),
      });
    };
    update();
    // Erst bei der ersten Datei oder der letzten gelöschten ändert sich etwas.
    const unsubscribe = options.vault.on((event) => {
      if (event.type === 'create' || event.type === 'delete') update();
    });
    return toDisposable(unsubscribe);
  };
}

function actionButton(
  document: Document,
  label: string,
  hotkey: string | null,
  run: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'empty-state-action';
  const labelEl = document.createElement('span');
  labelEl.textContent = label;
  button.append(labelEl);
  if (hotkey) {
    const kbdEl = document.createElement('kbd');
    kbdEl.className = 'mycel-new-tab-hotkey';
    kbdEl.textContent = hotkey;
    button.append(kbdEl);
  }
  button.addEventListener('click', run);
  return button;
}

/** Legt „Unbenannt.md“ (oder mit Zähler) im Stamm an und öffnet sie in diesem Tab. */
async function createNote(vault: Vault, leaf: WorkspaceLeaf): Promise<void> {
  const file = await vault.create(availableChildPath(vault.root, 'Unbenannt', '.md'), '');
  leaf.workspace.setActiveLeaf(leaf);
  focusEditor(await leaf.workspace.openFile(file.path));
}
