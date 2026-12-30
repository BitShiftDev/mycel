import { t } from '@mycel/i18n';
import {
  deviceKind,
  FILE_EXPLORER_HOVER_SOURCE,
  FILE_EXPLORER_VIEW_TYPE,
  FileActions,
  FileExplorerView,
  FileOperations,
  fileVisibilitySettingTab,
  HeadingRename,
  HeadingRenameSettings,
  focusEditor,
  renameInFileExplorer,
  showNotice,
  revealInFileExplorer,
  type Hotkey,
  type Workspace,
} from '@mycel/api-v2';
import {
  describeError,
  isExecutableFile,
  VaultFile,
  VaultFolder,
  type VaultEntry,
} from '@mycel/core';
import { isInboxFolder } from '../inbox/inbox-folder';
import { GlobalSearch } from '../search/global-search';
import type { CorePlugin } from '../session/core-plugin';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';

export { FILE_EXPLORER_VIEW_TYPE };

/** Legt eine Notiz neben der aktiven Datei an und öffnet sie; ID wie bei Obsidian. */
export const NEW_NOTE_COMMAND = 'file-explorer:new-file';

let workspace: Workspace | null = null;

/**
 * Dateibaum als internes Plugin (Bauplan 5, P1), standardmäßig in der linken Seitenleiste. Die View
 * selbst ist reines DOM aus API v2, weil Plugins sie ergänzen.
 *
 * Löschen, Verschieben, Umbenennen und Duplizieren (Bauplan 9.1, Punkt 6) gibt es im Baum und als
 * Befehle für die aktive Datei, damit sie auch ohne Maus und ohne offenen Baum erreichbar sind.
 */
export const fileExplorerPlugin: CorePlugin = {
  id: 'file-explorer',
  load({ workbench, vault, metadataCache, injector, disposables }) {
    workspace = null;
    let actions: FileActions | null = null;
    disposables.add(() => {
      workspace = null;
      actions = null;
    });
    const headingSettings = new HeadingRenameSettings(workbench.config);
    const onError = (error: unknown) => injector.get(VaultSession).error.set(describeError(error));
    /** Der Workspace steht erst beim Öffnen einer View fest, deshalb entstehen die Aktionen spät. */
    const actionsFor = (current: Workspace): FileActions => {
      actions ??= new FileActions({
        workbench,
        vault,
        operations: new FileOperations({
          vault,
          workspace: current,
          metadataCache,
          // Wie in Obsidian `alwaysUpdateLinks`; Mycel zieht Links ohne Rückfrage nach, solange
          // die Einstellung nicht ausdrücklich `false` ist (Rückgängig nimmt es zurück).
          updateLinks: () => workbench.config.get('alwaysUpdateLinks') !== false,
          syncHeadings: () => headingSettings.enabled,
        }),
        offerUndo,
        onError: (what, error) => showError(workbench.document, what, error),
      });
      return actions;
    };
    disposables.add(
      workbench.views.register(
        FILE_EXPLORER_VIEW_TYPE,
        (leaf) =>
          new FileExplorerView(leaf, {
            workbench,
            vault,
            actions: actionsFor(leaf.workspace),
            onError,
            openFolder: (folder, mode) => {
              if (!workbench.appearance.usesNewDesign) return false;
              const shown = isInboxFolder(vault, folder)
                ? leaf.workspace.showInbox(mode)
                : leaf.workspace.showFolder(folder.path, mode);
              void shown.catch(onError);
              return true;
            },
          }),
      ),
    );
    /**
     * Umbenannt wird im Baum. Auf dem Handy liegt der in der Schublade und hinter der
     * Bildschirmtastatur, dort fragt stattdessen ein Dialog.
     */
    const rename = (current: Workspace, path: string): Promise<boolean> => {
      const entry = deviceKind() === 'phone' ? vault.getEntry(path) : null;
      return entry ? renameInDialog(current, entry) : renameInFileExplorer(current, path);
    };
    const renameInDialog = async (current: Workspace, entry: VaultEntry): Promise<boolean> => {
      const isNote = entry instanceof VaultFile && entry.extension === 'md';
      const fullName = (value: string) => (isNote ? `${value}.md` : value);
      const { askForText } = await import('@mycel/api-v2/editor-tools');
      const name = await askForText({
        document: workbench.document,
        keymap: workbench.keymap,
        title: t('common.rename'),
        value: isNote ? entry.basename : entry.name,
        submitLabel: t('common.rename'),
        problem: (value) => actionsFor(current).operations.renameProblem(entry, fullName(value)),
      });
      return name !== null && actionsFor(current).rename(entry, fullName(name));
    };
    // Welche Dateiformate der Baum außer den unterstützten zeigt (Bauplan 1, Grundsatz 5).
    disposables.add(
      workbench.settingTabs.add(
        fileVisibilitySettingTab(
          workbench.document,
          workbench.fileVisibility,
          vault,
          headingSettings,
        ),
      ),
    );
    // Der Dateiname folgt der ersten Überschrift, wenn man es einschaltet.
    const headingRename = new HeadingRename({
      activeEditor: workbench.activeEditor,
      settings: headingSettings,
      problem: (current, file, name) => actionsFor(current).operations.renameProblem(file, name),
      rename: (current, file, name) => actionsFor(current).rename(file, name),
      notify: (message) => showNotice(workbench.document, message, { duration: 8000 }),
    });
    disposables.add(() => headingRename.dispose());
    disposables.add(
      workbench.fileMenus.add((menu, { entry, source }) => {
        if (source !== 'file-explorer-context-menu' || !(entry instanceof VaultFolder)) return;
        menu.addItem({
          title: t('menu.searchInFolder'),
          icon: 'search',
          onClick: () => void injector.get(GlobalSearch).open(`path:"${entry.path}/"`),
        });
      }),
    );
    // Android zeigt Dateien nicht in ihrem Ordner, gibt sie aber an andere Apps weiter.
    const isMobile = deviceKind() !== 'desktop';
    // Nur mit Main-Prozess: Ohne Brücke (Browser, Tests) gäbe es keinen Dateimanager zu öffnen.
    const bridge = injector.get(VAULT_BRIDGE);
    const showInSystem = bridge?.reveal
      ? (path: string) =>
          void bridge
            .reveal?.(path)
            .catch((error: unknown) =>
              showError(
                workbench.document,
                t(isMobile ? 'mobile.shareFailed' : 'menu.showInFileManagerFailed'),
                error,
              ),
            )
      : null;
    if (showInSystem) {
      disposables.add(
        workbench.fileMenus.add((menu, { entry }) => {
          if (isMobile && !(entry instanceof VaultFile)) return;
          menu.addItem({
            title: t(isMobile ? 'mobile.share' : 'menu.showInFileManager'),
            icon: isMobile ? 'upload' : 'folder-open',
            onClick: () => showInSystem(entry.path),
          });
        }),
      );
    }
    // Jede Datei, nicht nur Formate ohne Ansicht: Auch eine Notiz oder ein PDF will man mal im
    // eigenen Programm bearbeiten. Programme und Skripte bekommen den Eintrag nicht, der
    // Main-Prozess lehnt sie ohnehin ab.
    const openInSystem = bridge?.openInSystem
      ? (path: string) =>
          void bridge
            .openInSystem?.(path)
            .catch((error: unknown) =>
              showError(workbench.document, t('menu.openInDefaultAppFailed'), error),
            )
      : null;
    // Für Plugins (`app.openWithDefaultApp`, `app.showInFolder`): Dort meldet der Aufrufer
    // Fehler selbst, deshalb ohne Hinweis und mit dem Fehler als Ergebnis.
    if (bridge?.openInSystem && bridge.reveal) {
      const open = bridge.openInSystem.bind(bridge);
      const reveal = bridge.reveal.bind(bridge);
      disposables.add(
        workbench.provideSystemShell({ openWithDefaultApp: open, showInFolder: reveal }),
      );
    }
    // Für Plugins (`fileManager.promptForDeletion`, `promptForFileRename`): dieselben Abläufe wie
    // im Baum, also Löschen sofort mit Rückgängig statt einer Rückfrage.
    disposables.add(
      workbench.provideFilePrompts({
        trash: async (path) => {
          const entry = vault.getEntry(path);
          return workspace !== null && entry !== null && actionsFor(workspace).trash([entry]);
        },
        rename: async (path) =>
          workspace !== null && vault.getEntry(path) !== null && rename(workspace, path),
      }),
    );
    const canOpenInSystem = (entry: unknown): entry is VaultFile =>
      entry instanceof VaultFile && !isExecutableFile(entry.path);
    if (openInSystem) {
      disposables.add(
        workbench.fileMenus.add((menu, { entry }) => {
          if (!canOpenInSystem(entry)) return;
          menu.addItem({
            title: t(isMobile ? 'mobile.openInOtherApp' : 'menu.openInDefaultApp'),
            icon: 'external-link',
            onClick: () => openInSystem(entry.path),
          });
        }),
      );
    }
    disposables.add(
      workbench.hoverLinks.registerSource(FILE_EXPLORER_HOVER_SOURCE, {
        display: t('views.files'),
        defaultMod: true,
      }),
    );

    const activeFile = () => {
      const path = workspace?.getActiveFile();
      return path ? vault.getFile(path) : null;
    };
    const hasActiveFile = () => activeFile() !== null;
    /** Wo Neues hinkommt: neben die aktive Datei oder in den Ordner, dessen Seite offen ist. */
    const activeFolder = () =>
      activeFile()?.parent ?? vault.getFolder(workspace?.getActiveFolder() ?? '/') ?? vault.root;
    const command = (
      id: string,
      name: string,
      icon: string,
      run: (current: Workspace) => void | Promise<unknown>,
      enabled: () => boolean = hasActiveFile,
      hotkeys?: readonly Hotkey[],
    ) =>
      disposables.add(
        workbench.commands.register({
          id,
          name,
          icon,
          hotkeys,
          isEnabled: () => workspace !== null && enabled(),
          run: () => {
            if (workspace) void Promise.resolve(run(workspace)).catch(onError);
          },
        }),
      );

    command(
      'file-explorer:reveal-active-file',
      t('commands.revealInTree'),
      'folder-open',
      (current) => {
        const path = current.getActiveFile();
        if (path) return revealInFileExplorer(current, path);
        return undefined;
      },
    );
    if (showInSystem) {
      command(
        'file-explorer:show-in-system-explorer',
        t(isMobile ? 'mobile.shareFile' : 'commands.revealInFileManager'),
        isMobile ? 'upload' : 'folder-open',
        () => {
          const file = activeFile();
          if (file) showInSystem(file.path);
        },
      );
    }
    if (openInSystem) {
      command(
        'file-explorer:open-with-default-app',
        t(isMobile ? 'mobile.openInOtherApp' : 'commands.openInDefaultApp'),
        'external-link',
        () => {
          const file = activeFile();
          if (canOpenInSystem(file)) openInSystem(file.path);
        },
        () => canOpenInSystem(activeFile()),
      );
    }
    command(
      NEW_NOTE_COMMAND,
      t('commands.newNote'),
      'file-plus',
      async (current) => {
        const parent = activeFolder();
        const file = await actionsFor(current).operations.createNote(parent);
        focusEditor(await current.showFile(file.path));
      },
      () => true,
      [{ modifiers: ['Mod'], key: 'N' }],
    );
    command(
      'file-explorer:new-folder',
      t('commands.newFolder'),
      'folder-plus',
      async (current) => {
        const parent = activeFolder();
        const folder = await actionsFor(current).operations.createFolder(parent);
        await rename(current, folder.path);
      },
      () => true,
    );
    command('file-explorer:rename-file', t('commands.renameFile'), 'pencil', (current) => {
      const file = activeFile();
      return file ? rename(current, file.path) : undefined;
    });
    command('file-explorer:move-file', t('commands.moveFile'), 'folder-open', (current) => {
      const file = activeFile();
      if (file) actionsFor(current).chooseFolderAndMove([file]);
    });
    command(
      'file-explorer:duplicate-file',
      t('commands.duplicateFile'),
      'copy',
      async (current) => {
        const file = activeFile();
        const copy = file ? await actionsFor(current).duplicate(file) : null;
        if (copy) await current.showFile(copy.path);
      },
    );
    command('app:delete-file', t('commands.deleteFile'), 'trash', (current) => {
      const file = activeFile();
      return file ? actionsFor(current).trash([file]) : undefined;
    });
  },
  async onLayoutReady(current) {
    workspace = current;
    await current.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
  },
};
