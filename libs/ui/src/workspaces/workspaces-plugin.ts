import { t } from '@mycel/i18n';
import {
  prepareFuzzySearch,
  PromptModal,
  renderMatches,
  SavedWorkspaces,
  showNotice,
  sortSearchResults,
  type SavedWorkspace,
  type SearchResult,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { showError } from '../workspace/offer-undo';
import { addRibbonAction } from '../workspace/ribbon-action';
import { addStatusBarButton } from '../workspace/status-bar-button';
import type { WorkspaceActions, WorkspacesModal } from './workspaces-modal';

/** ID wie beim Kern-Plugin. */
export const WORKSPACES_ID = 'workspaces';
export const MANAGE_WORKSPACES_COMMAND = 'workspaces:open-modal';
export const SAVE_WORKSPACE_COMMAND = 'workspaces:save';
export const LOAD_WORKSPACE_COMMAND = 'workspaces:load';

const UNDO_DURATION_MS = 12_000;

interface WorkspaceMatch {
  readonly entry: SavedWorkspace;
  readonly match: SearchResult;
}

/** Schnellauswahl für den Befehl „Arbeitsbereich laden“. */
class LoadWorkspaceModal extends PromptModal<WorkspaceMatch> {
  constructor(
    workbench: Workbench,
    private readonly saved: SavedWorkspaces,
    private readonly load: (name: string) => void,
  ) {
    super(workbench);
    this.setPlaceholder(t('workspaces.load'));
    this.emptyStateText = t('workspaces.none');
  }

  protected getSuggestions(query: string): WorkspaceMatch[] {
    const entries = this.saved.list();
    if (query.trim() === '') {
      return entries.map((entry) => ({ entry, match: { score: 0, matches: [] } }));
    }
    const search = prepareFuzzySearch(query);
    const results = entries.flatMap((entry) => {
      const match = search(entry.name);
      return match ? [{ entry, match }] : [];
    });
    sortSearchResults(results);
    return results;
  }

  protected renderSuggestion(item: WorkspaceMatch, el: HTMLElement): void {
    const titleEl = el.ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, item.entry.name, item.match.matches);
    el.append(titleEl);
  }

  protected onChooseSuggestion(item: WorkspaceMatch): void {
    this.load(item.entry.name);
  }
}

/**
 * Gespeicherte Arbeitsbereiche als internes Plugin (Bauplan 5, P4: workspaces): die Anordnung aus
 * Tabs, Teilungen, Seitenleisten und Fenstern unter einem Namen merken, laden und löschen.
 * Einstiege: Knopf in der Ribbon-Leiste, Name des aktiven Arbeitsbereichs in der Statusleiste und
 * die Befehle.
 */
export const workspacesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let ready: Promise<void> = Promise.resolve();

  return {
    id: WORKSPACES_ID,
    load({ workbench, vault, disposables }) {
      workspace = null;
      const document = workbench.document;
      const saved = new SavedWorkspaces(vault.adapter, { vault });
      ready = saved.load();
      disposables.add(() => saved.dispose());

      const save = (name: string) => {
        if (!workspace) return;
        try {
          const previous = saved.save(name, workspace.serialize());
          if (!previous) {
            showNotice(document, t('workspaces.saved', { name }));
            return;
          }
          showNotice(document, t('workspaces.overwritten', { name }), {
            duration: UNDO_DURATION_MS,
            action: { label: t('app.undo'), run: () => saved.put(previous, true) },
          });
        } catch (error) {
          showError(document, t('workspaces.saveFailed'), error);
        }
      };

      const show = async (current: Workspace, layout: unknown, name: string | null) => {
        await current.replaceLayout(layout);
        saved.setActive(name);
      };
      const load = (name: string) => {
        const current = workspace;
        const entry = saved.get(name);
        if (!current || !entry) return;
        const before: unknown = JSON.parse(JSON.stringify(current.serialize()));
        const previous = saved.activeName;
        const failed = (error: unknown) =>
          showError(document, t('workspaces.loadFailed', { name }), error);
        void show(current, entry.layout, name).then(
          () =>
            showNotice(document, t('workspaces.loaded', { name }), {
              duration: UNDO_DURATION_MS,
              action: {
                label: t('app.undo'),
                run: () => void show(current, before, previous).catch(failed),
              },
            }),
          failed,
        );
      };

      const remove = (name: string) => {
        try {
          const wasActive = saved.activeName === name;
          const entry = saved.delete(name);
          if (!entry) return;
          showNotice(document, t('workspaces.deleted', { name }), {
            duration: UNDO_DURATION_MS,
            action: { label: t('app.undo'), run: () => saved.put(entry, wasActive) },
          });
        } catch (error) {
          showError(document, t('workspaces.deleteFailed'), error);
        }
      };

      const actions: WorkspaceActions = { save, load, remove };
      disposables.add(workbench.provideSavedWorkspaces({ store: saved, ...actions }));
      // Der Dialog lädt erst beim ersten Aufruf; er zählt nicht zum Startbundle.
      let modal: Promise<WorkspacesModal> | null = null;
      disposables.add(() => void modal?.then((dialog) => dialog.close()));
      const manage = () => {
        if (!workspace) return;
        modal ??= import('./workspaces-modal').then(
          (module) => new module.WorkspacesModal(workbench, saved, actions),
        );
        void modal.then(
          // Inzwischen kann der Vault gewechselt haben.
          (dialog) => workspace && dialog.open(),
          (error: unknown) => showError(document, t('workspaces.dialogFailed'), error),
        );
      };

      disposables.add(
        workbench.commands.register({
          id: MANAGE_WORKSPACES_COMMAND,
          name: t('commands.manageWorkspaces'),
          icon: 'columns-2',
          isEnabled: () => workspace !== null,
          run: manage,
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: SAVE_WORKSPACE_COMMAND,
          name: t('commands.saveWorkspace'),
          icon: 'save',
          isEnabled: () => workspace !== null,
          // Ohne aktiven Arbeitsbereich fehlt der Name; dann fragt der Dialog danach.
          run: () => (saved.activeName === null ? manage() : save(saved.activeName)),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: LOAD_WORKSPACE_COMMAND,
          name: t('commands.loadWorkspace'),
          icon: 'columns-2',
          isEnabled: () => workspace !== null && saved.list().length > 0,
          run: () => void new LoadWorkspaceModal(workbench, saved, load).open(),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'columns-2',
          label: t('workspaces.title'),
          commandId: MANAGE_WORKSPACES_COMMAND,
          run: manage,
        }),
      );

      const status = addStatusBarButton(workbench, 'plugin-workspaces', manage);
      disposables.add(status.disposable);
      const update = () => {
        const name = saved.activeName;
        status.el.hidden = name === null;
        status.el.textContent = name ?? '';
        status.el.setAttribute('aria-label', t('workspaces.manageNamed', { name: name ?? '' }));
        status.el.title = t('commands.manageWorkspaces');
      };
      disposables.add(saved.on(update));
      disposables.add(() => (workspace = null));
    },
    async onLayoutReady(current) {
      // Erst nach dem Lesen der Datei bedienbar, sonst überschriebe ein frühes Speichern alles.
      await ready;
      workspace = current;
    },
    async onClose() {
      workspace = null;
    },
  };
})();
