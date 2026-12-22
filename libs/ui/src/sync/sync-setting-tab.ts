import type { SettingTabContribution } from '@mycel/api-v2';
import type { SyncSetupActions } from './sync-setup-actions';

export interface SyncSettingTabOptions {
  readonly loadSetup: () => Promise<SyncSetupActions>;
  readonly isAutomatic: () => boolean;
  /** Schaltet um und liefert, was danach gilt; beim Einschalten kann der Nutzer noch ablehnen. */
  readonly setAutomatic: (value: boolean) => Promise<boolean>;
}

/**
 * Tab „Synchronisierung“. Der Schalter liegt im Profil und nicht in `.mycel/`: Sonst schaltete ein
 * fremder Vault den Sync selbst ein, und ein Gerät entschiede für alle anderen.
 * Der Inhalt lädt erst beim ersten Öffnen, weil das Startbundle keinen Platz dafür hat.
 */
export class SyncSettingTab implements SettingTabContribution {
  readonly id = 'sync';
  readonly name = 'Synchronisierung';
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
