import type { ComponentRef, EnvironmentInjector } from '@angular/core';
import {
  FileRecovery,
  fileRecoverySettingsFromJson,
  IndexedDbSnapshotStorage,
  type SnapshotStorage,
  type Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import type { CorePlugin, CorePluginContext } from '../session/core-plugin';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';
import { AngularView } from '../workspace/angular-view';
import { registerLeafMenuItems } from '../workspace/leaf-menu-items';
import { showError } from '../workspace/offer-undo';
import { addRibbonAction } from '../workspace/ribbon-action';
import type { FileRecoveryContext, FileRecoveryPane } from './file-recovery-pane';

/** ID wie beim Kern-Plugin; zugleich Name der Einstellungsdatei `file-recovery.json`. */
export const FILE_RECOVERY_ID = 'file-recovery';
export const FILE_RECOVERY_VIEW_TYPE = 'file-recovery';
export const OPEN_FILE_RECOVERY_COMMAND = 'file-recovery:open';

/** Abgelaufene Snapshots auch in lange laufenden Sitzungen entfernen. */
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

export interface FileRecoveryPluginOptions {
  /** Ablage der Snapshots; `null` schaltet die Funktion ab. Standard ist IndexedDB. */
  readonly openStorage?: (context: CorePluginContext) => SnapshotStorage | null;
}

function openIndexedDb({ info, workbench }: CorePluginContext): SnapshotStorage | null {
  const factory = workbench.document.defaultView?.indexedDB;
  // Je Vault-Ordner eine Datenbank im Profil der App.
  return factory ? new IndexedDbSnapshotStorage(factory, `mycel-file-recovery:${info.root}`) : null;
}

class FileRecoveryView extends AngularView<FileRecoveryPane> {
  private requested: string | null = null;
  private pane: ComponentRef<FileRecoveryPane> | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    injector: EnvironmentInjector,
    private readonly context: FileRecoveryContext,
  ) {
    super(
      leaf,
      { load: () => import('./file-recovery-pane').then((module) => module.FileRecoveryPane) },
      injector,
    );
  }

  getViewType(): string {
    return FILE_RECOVERY_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Frühere Versionen';
  }

  override getIcon(): string {
    return 'history';
  }

  // Bewusst `path` statt `file`: Der Tab soll nicht als geöffnete Notiz gelten.
  override getState(): Record<string, unknown> {
    const path = this.instance?.path() ?? this.requested;
    return path === null ? {} : { path };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    const path = state['path'];
    if (typeof path !== 'string') return;
    this.requested = path;
    this.pane?.setInput('path', path);
  }

  protected override onComponentCreated(ref: ComponentRef<FileRecoveryPane>): void {
    this.pane = ref;
    ref.setInput('context', this.context);
    ref.setInput('path', this.requested);
  }

  protected override async onClose(): Promise<void> {
    this.pane = null;
    await super.onClose();
  }
}

/** Zeigt die Ansicht in ihrem Tab oder einem neuen, mit `path` bei dieser Datei. */
async function showVersions(workspace: Workspace, path: string | null): Promise<void> {
  const leaf = workspace.getLeavesOfType(FILE_RECOVERY_VIEW_TYPE)[0] ?? workspace.getLeaf('tab');
  await leaf.setViewState({
    type: FILE_RECOVERY_VIEW_TYPE,
    ...(path === null ? {} : { state: { path } }),
  });
  workspace.revealLeaf(leaf);
  workspace.setActiveLeaf(leaf);
}

/**
 * Dateiwiederherstellung als internes Plugin (Bauplan 5, P4: file-recovery): sichert Notizen und
 * Canvas beim Öffnen und nach Änderungen und zeigt die Versionen in einem eigenen Tab. Einstiege:
 * Knopf in der Ribbon-Leiste, Kontextmenü eines Tabs, Befehl `file-recovery:open`.
 */
export function createFileRecoveryPlugin(options: FileRecoveryPluginOptions = {}): CorePlugin {
  let workspace: Workspace | null = null;
  /** Gesetzt in `load`, gerufen in `onLayoutReady`. */
  let watch: ((workspace: Workspace) => void) | null = null;
  let recovery: FileRecovery | null = null;

  return {
    id: FILE_RECOVERY_ID,
    load(context) {
      const { workbench, vault, disposables, injector } = context;
      workspace = null;
      watch = null;
      recovery = null;
      const storage = (options.openStorage ?? openIndexedDb)(context);
      if (!storage) {
        console.warn('Dateiwiederherstellung ist aus: keine Ablage für Snapshots.');
        return;
      }
      const settings = () =>
        fileRecoverySettingsFromJson(workbench.config.pluginOptions(FILE_RECOVERY_ID));
      const active = new FileRecovery(vault, storage, { settings });
      recovery = active;
      disposables.add(() => void active.dispose());
      const paneContext: FileRecoveryContext = {
        vault,
        recovery: active,
        settings,
        workspace: () => workspace,
      };

      const open = (path: string | null) => {
        if (!workspace) return;
        void showVersions(workspace, path).catch((error: unknown) =>
          showError(workbench.document, 'Die früheren Versionen ließen sich nicht zeigen', error),
        );
      };
      /** Datei des aktiven Tabs, falls sie gesichert wird. */
      const activePath = () => {
        const path = workspace?.getActiveFile() ?? null;
        return path !== null && active.covers(path) ? path : null;
      };

      disposables.add(
        workbench.views.register(
          FILE_RECOVERY_VIEW_TYPE,
          (leaf) => new FileRecoveryView(leaf, injector, paneContext),
        ),
      );
      disposables.add(
        workbench.commands.register({
          id: OPEN_FILE_RECOVERY_COMMAND,
          name: 'Frühere Versionen anzeigen',
          icon: 'history',
          isEnabled: () => workspace !== null,
          run: () => open(activePath()),
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'history',
          label: 'Frühere Versionen',
          commandId: OPEN_FILE_RECOVERY_COMMAND,
          run: () => open(activePath()),
        }),
      );
      disposables.add(
        registerLeafMenuItems(workbench, (leaf) => {
          const file = leaf.getViewState().state?.['file'];
          if (typeof file !== 'string' || !active.covers(file)) return [];
          return [{ title: 'Frühere Versionen', icon: 'history', onClick: () => open(file) }];
        }),
      );
      disposables.add(
        workbench.settingTabs.add(
          new CorePluginSettingTab(
            workbench.document,
            workbench.config,
            FILE_RECOVERY_ID,
            'Dateiwiederherstellung',
            [
              {
                kind: 'dropdown',
                key: 'intervalMinutes',
                name: 'Abstand zwischen Versionen',
                desc: 'So oft sichert Mycel höchstens, während sich eine Datei ändert.',
                fallback: '5',
                entries: [
                  ['1', '1 Minute'],
                  ['2', '2 Minuten'],
                  ['5', '5 Minuten'],
                  ['10', '10 Minuten'],
                  ['30', '30 Minuten'],
                ],
              },
              {
                kind: 'dropdown',
                key: 'keepDays',
                name: 'Aufbewahren',
                desc: 'Ältere Versionen werden entfernt. Sie liegen im Profil der App, nicht im Vault.',
                fallback: '7',
                entries: [
                  ['1', '1 Tag'],
                  ['7', '7 Tage'],
                  ['30', '30 Tage'],
                  ['90', '90 Tage'],
                  ['365', '1 Jahr'],
                ],
              },
            ],
          ),
        ),
      );

      // Beim Öffnen einer Datei sichern, damit der Stand vor der ersten Änderung erhalten bleibt.
      watch = (current) => {
        const seen = new WeakMap<WorkspaceLeaf, string>();
        const note = (leaf: WorkspaceLeaf) => {
          const file = leaf.getViewState().state?.['file'];
          if (typeof file !== 'string' || seen.get(leaf) === file) return;
          seen.set(leaf, file);
          void active.capture(file);
        };
        disposables.add(
          current.on((event) => {
            if (event.type === 'view-change') note(event.leaf);
          }),
        );
        for (const model of current.layout.leaves()) {
          const leaf = current.getLeafById(model.id);
          if (leaf) note(leaf);
        }
        void active.prune();
        const timer = setInterval(() => void active.prune(), PRUNE_INTERVAL_MS);
        disposables.add(() => clearInterval(timer));
      };
      disposables.add(() => {
        workspace = null;
        watch = null;
        recovery = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
      watch?.(current);
    },
    async onClose() {
      await recovery?.flush();
    },
  };
}

export const fileRecoveryPlugin: CorePlugin = createFileRecoveryPlugin();
