import { t } from '@mycel/i18n';
import type { SettingTabContribution } from '@mycel/api-v2';
import type { IpcInvoke, Vault } from '@mycel/core';
import type { SyncConsent } from './sync-consent';
import type { SyncController } from './sync-controller';
import type { SyncSetupActions } from './sync-setup-actions';
import type { VaultStorage } from './vault-storage';

export interface SyncSettingTabOptions {
  readonly loadSetup: () => Promise<SyncSetupActions>;
  readonly sync: Pick<
    SyncController,
    | 'canRun'
    | 'isRunning'
    | 'run'
    | 'isAutomatic'
    | 'setAutomatic'
    | 'preferences'
    | 'setPreferences'
    | 'onRun'
    | 'showConflicts'
  >;
  readonly consent: SyncConsent;
  readonly storage: VaultStorage;
  readonly vault: Vault;
  readonly invoke: IpcInvoke;
  readonly closeSettings: () => void;
}

/**
 * Tab „Synchronisierung“. Der Schalter liegt im Profil und nicht in `.mycel/`: Sonst schaltete ein
 * fremder Vault den Sync selbst ein, und ein Gerät entschiede für alle anderen.
 * Der Inhalt lädt erst beim ersten Öffnen, weil das Startbundle keinen Platz dafür hat.
 */
export class SyncSettingTab implements SettingTabContribution {
  readonly id = 'sync';
  readonly name = t('settings.tabSync');
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private view: import('./sync-setting-view').SyncSettingView | null = null;
  private shown = 0;

  constructor(
    document: Document,
    private readonly options: SyncSettingTabOptions,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-sync-settings';
  }

  async display(): Promise<void> {
    const shown = ++this.shown;
    const [{ SyncSettingView }, setup] = await Promise.all([
      import('./sync-setting-view'),
      this.options.loadSetup(),
    ]);
    if (shown !== this.shown) return;
    this.view ??= new SyncSettingView(this.containerEl, this.options, setup);
    this.view.show();
  }

  hide(): void {
    this.shown++;
    this.view?.hide();
  }
}
