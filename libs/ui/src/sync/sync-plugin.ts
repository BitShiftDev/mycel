import { t } from '@mycel/i18n';
import { showNotice } from '@mycel/api-v2';
import { deviceKind, hostIpc, IpcVaultSync, MOBILE_CHANNELS } from '@mycel/core';
import type { CorePlugin, CorePluginContext } from '../session/core-plugin';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { createRibbonAction } from '../workspace/ribbon-action';
import { addStatusBarButton } from '../workspace/status-bar-button';
import { SyncConsent } from './sync-consent';
import { SyncController } from './sync-controller';
import { SyncSettingTab } from './sync-setting-tab';
import { VaultStorage } from './vault-storage';

export const SYNC_COMMAND = 'sync:run';
export const SYNC_SETUP_COMMAND = 'sync:setup';

/** Knopf in der Ribbon-Leiste und Stand in der Statusleiste; `run` für Klicks auf beide. */
function addControls({ workbench, disposables }: CorePluginContext, run: () => void) {
  const ribbon = createRibbonAction(workbench, {
    icon: 'refresh-cw',
    label: t('sync.action'),
    commandId: SYNC_COMMAND,
    className: 'mycel-ribbon-sync',
    run,
  });
  disposables.add(ribbon.disposable);
  const status = addStatusBarButton(workbench, 'plugin-sync', run);
  disposables.add(status.disposable);
  return (text: string, detail: string) => {
    status.el.hidden = false;
    status.el.textContent = text;
    status.el.title = detail;
    status.el.setAttribute('aria-label', `${text}. ${detail}`);
    // Das Handy hat keine Statusleiste; dort nennt der Knopf in der Seitenleiste den Stand.
    if (deviceKind() === 'phone') ribbon.el.setAttribute('aria-label', text);
  };
}

/**
 * „Synchronisieren“ als internes Plugin: Befehl, Knopf in der Ribbon-Leiste, Stand in der
 * Statusleiste und Tab in den Einstellungen. Knopf und Stand gibt es nur in Vaults mit
 * Git-Repository; der Befehl sagt sonst, was fehlt. Von selbst läuft der Sync erst, wenn der Nutzer
 * das für den Vault einschaltet.
 */
export const syncPlugin: CorePlugin = (() => {
  let controller: SyncController | null = null;
  let offerSetup: (() => void) | null = null;

  return {
    id: 'sync',
    load(context) {
      const { info, workbench, vault, injector, disposables } = context;
      const { document } = workbench;
      controller = null;
      const bridge = injector.get(VAULT_BRIDGE);
      if (!bridge) return;
      /** Zuletzt gemeldeter Stand, falls Knopf und Statusleiste erst danach erscheinen. */
      let status: readonly [text: string, detail: string] = [t('sync.action'), t('sync.hint')];
      let render: ((text: string, detail: string) => void) | null = null;
      const storage = new VaultStorage(document.defaultView?.localStorage ?? null, info.root);
      const consent = new SyncConsent(storage);
      const active = new SyncController({
        context,
        transport: new IpcVaultSync(bridge.invoke),
        consent,
        storage,
        show: (text, detail) => {
          status = [text, detail];
          render?.(text, detail);
        },
        reportCloseProgress: () => bridge.reportCloseProgress?.(),
      });
      controller = active;
      const showControls = () => {
        if (render || controller !== active) return;
        render = addControls(context, () => active.run());
        render(...status);
      };
      const loadSetup = async () =>
        (await import('./sync-setup-actions')).createSyncSetupActions({
          workbench,
          vaultName: info.name,
          invoke: bridge.invoke,
          onConnected: (address) => {
            showControls();
            void active.connected(address);
          },
        });
      // Nur nachsehen, ob es ein Repository gibt; Git selbst läuft hier nicht.
      const hasRepository = async () => (await vault.adapter.stat('.git')) !== null;

      disposables.add(
        workbench.commands.register({
          id: SYNC_COMMAND,
          name: t('commands.syncVault'),
          icon: 'refresh-cw',
          isEnabled: () => active.canRun,
          run: () => active.run(),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: SYNC_SETUP_COMMAND,
          name: t('commands.connectVault'),
          icon: 'refresh-cw',
          run: () => void loadSetup().then((setup) => setup.connect()),
        }),
      );
      disposables.add(
        workbench.settingTabs.add(
          new SyncSettingTab(document, {
            loadSetup,
            sync: active,
            consent,
            storage,
            vault,
            invoke: bridge.invoke,
            closeSettings: () => workbench.settingsDialog?.close(),
          }),
        ),
      );
      const ipc = deviceKind() === 'desktop' ? null : hostIpc();
      if (ipc) {
        const leave = () => active.leave();
        const resume = () => active.resume();
        ipc.on(MOBILE_CHANNELS.pause, leave);
        ipc.on(MOBILE_CHANNELS.resume, resume);
        disposables.add(() => {
          ipc.removeListener(MOBILE_CHANNELS.pause, leave);
          ipc.removeListener(MOBILE_CHANNELS.resume, resume);
        });
        // Die Notizen liegen meist schon auf dem Rechner; der Vault auf dem Handy beginnt leer.
        offerSetup = () => {
          if (vault.files().length > 0) return;
          void hasRepository().then((isRepository) => {
            if (isRepository || controller !== active) return;
            showNotice(document, t('mobile.getVault'), {
              duration: 0,
              action: {
                label: t('mobile.connect'),
                run: () => void workbench.commands.execute(SYNC_SETUP_COMMAND),
              },
            });
          });
        };
        disposables.add(() => {
          offerSetup = null;
        });
      }
      void hasRepository()
        .then((isRepository) => {
          if (isRepository) showControls();
        })
        .catch((error: unknown) => console.error('Git-Repository nicht prüfbar:', error));
      disposables.add(() => {
        active.close();
        if (controller === active) controller = null;
      });
    },
    onLayoutReady(workspace) {
      controller?.open(workspace);
      offerSetup?.();
    },
    async onQuit() {
      await controller?.finish();
    },
    async onClose() {
      // Beim Wechsel des Vaults gibt es kein `onQuit`.
      await controller?.finish();
      controller?.close();
      controller = null;
    },
  };
})();
