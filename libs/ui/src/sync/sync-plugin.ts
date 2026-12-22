import { confirmDialog, showNotice, type Workspace } from '@mycel/api-v2';
import {
  describeError,
  IpcVaultSync,
  syncVault,
  type SyncReport,
  type SyncTarget,
} from '@mycel/core';
import type { CorePlugin, CorePluginContext } from '../session/core-plugin';
import { saveOpenViews } from '../session/save-open-views';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { addRibbonAction } from '../workspace/ribbon-action';
import { addStatusBarButton } from '../workspace/status-bar-button';
import { SyncConsent } from './sync-consent';
import { describeConflicts, describeKept, describeReport, describeSkipped } from './sync-messages';

export const SYNC_COMMAND = 'sync:run';

/** Länger als üblich: Wer auf einen Fehler wartet, schaut nicht immer gerade hin. */
const LONG_NOTICE_MS = 15_000;

function confirmTarget({ workbench }: CorePluginContext, target: SyncTarget): Promise<boolean> {
  return confirmDialog({
    document: workbench.document,
    keymap: workbench.keymap,
    title: 'Diesen Vault synchronisieren?',
    message:
      `Mycel lädt alle Dateien dieses Vaults nach ${target.address} (Branch „${target.branch}“) ` +
      'hoch und holt von dort die Änderungen deiner anderen Geräte. Was in .gitignore steht, bleibt ' +
      'hier. Dabei laufen auch Programme, die in den Git-Einstellungen dieses Ordners stehen; ' +
      'bestätige das nur für Vaults, denen du vertraust. Mycel fragt für dieses Ziel nur einmal.',
    confirmLabel: 'Synchronisieren',
  });
}

function showReport(
  { workbench, vault }: CorePluginContext,
  workspace: Workspace,
  report: SyncReport,
) {
  const { document } = workbench;
  showNotice(document, describeReport(report));
  const { conflicts, kept, skipped } = report;
  if (conflicts.length > 0) {
    // Kopien in versteckten Ordnern wie `.mycel/` lassen sich nicht in einem Tab öffnen.
    const copy = conflicts.map((entry) => entry.copy).find((path) => vault.getFile(path));
    showNotice(document, describeConflicts(conflicts), {
      duration: 0,
      ...(copy === undefined
        ? {}
        : {
            action: {
              label: conflicts.length === 1 ? 'Daneben öffnen' : 'Erste öffnen',
              run: () =>
                void workspace
                  .openFileOrSystem(copy, 'split')
                  .catch((error: unknown) => showNotice(document, describeError(error))),
            },
          }),
    });
  }
  if (kept.length > 0) showNotice(document, describeKept(kept), { duration: LONG_NOTICE_MS });
  if (skipped.length > 0) {
    showNotice(document, describeSkipped(skipped), { duration: LONG_NOTICE_MS });
  }
}

/**
 * „Synchronisieren“ als internes Plugin (Git-Sync, Phase 2): Befehl, Knopf in der Ribbon-Leiste und
 * Stand in der Statusleiste. Knopf und Stand gibt es nur in Vaults mit Git-Repository; der Befehl
 * sagt sonst, was fehlt. Es geschieht nichts, bevor jemand klickt.
 */
export const syncPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let context: CorePluginContext | null = null;
  let start: () => void = () => undefined;

  /** Knopf und Stand erst, wenn feststeht, dass es ein Repository gibt. */
  function showControls({ workbench, disposables }: CorePluginContext) {
    disposables.add(
      addRibbonAction(workbench, {
        icon: 'refresh-cw',
        label: 'Synchronisieren',
        commandId: SYNC_COMMAND,
        className: 'mycel-ribbon-sync',
        run: () => start(),
      }),
    );
    const status = addStatusBarButton(workbench, 'plugin-sync', () => start());
    disposables.add(status.disposable);
    return (text: string, detail: string) => {
      status.el.hidden = false;
      status.el.textContent = text;
      status.el.title = detail;
      status.el.setAttribute('aria-label', `${text}. ${detail}`);
    };
  }

  return {
    id: 'sync',
    load(loaded) {
      const { info, workbench, vault, injector, disposables } = loaded;
      const { document } = workbench;
      const bridge = injector.get(VAULT_BRIDGE);
      context = loaded;
      workspace = null;
      if (!bridge) return;
      const transport = new IpcVaultSync(bridge.invoke);
      const consent = new SyncConsent(document.defaultView?.localStorage ?? null, info.root);
      const isClosed = () => context !== loaded;
      let isRunning = false;
      let show: (text: string, detail: string) => void = () => undefined;

      const run = async (current: Workspace): Promise<void> => {
        const target = await transport.target();
        if (isClosed()) return;
        if (!consent.isGiven(target)) {
          if (!(await confirmTarget(loaded, target)) || isClosed()) return;
          consent.give(target);
        }
        show('Synchronisiert …', 'Der Abgleich läuft.');
        const unsaved = await saveOpenViews(current);
        if (unsaved) throw new Error(`${unsaved} Es wurde nichts synchronisiert.`);
        const report = await syncVault(vault, transport, { isCancelled: isClosed });
        if (!report || isClosed()) return;
        const time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        show(`Synchronisiert um ${time}`, `${describeReport(report)} Klicken gleicht erneut ab.`);
        showReport(loaded, current, report);
      };

      start = () => {
        if (!workspace || isRunning) return;
        isRunning = true;
        run(workspace)
          .catch((error: unknown) => {
            console.error('Synchronisieren gescheitert:', error);
            if (isClosed()) return;
            const reason = describeError(error);
            show('Nicht synchronisiert', `${reason} Klicken versucht es erneut.`);
            showNotice(document, `Synchronisieren ist gescheitert. ${reason}`, {
              duration: LONG_NOTICE_MS,
            });
          })
          .finally(() => (isRunning = false));
      };

      disposables.add(
        workbench.commands.register({
          id: SYNC_COMMAND,
          name: 'Vault synchronisieren',
          icon: 'refresh-cw',
          isEnabled: () => workspace !== null && !isRunning,
          run: () => start(),
        }),
      );
      // Nur nachsehen, ob es ein Repository gibt; Git selbst läuft erst auf Klick.
      void vault.adapter
        .stat('.git')
        .then((entry) => {
          if (!entry || isClosed()) return;
          show = showControls(loaded);
          show('Synchronisieren', 'Mit deinen anderen Geräten abgleichen.');
        })
        .catch((error: unknown) => console.error('Git-Repository nicht prüfbar:', error));
      disposables.add(() => {
        if (context === loaded) context = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
    },
    onClose() {
      workspace = null;
      context = null;
    },
  };
})();
