import { addToggle, createSettingRow, type SettingTabContribution } from '@mycel/api-v2';

export interface SyncSettingTabOptions {
  /** Ob der Vault ein Git-Repository ist. */
  readonly hasRepository: () => Promise<boolean>;
  readonly isAutomatic: () => boolean;
  /** Schaltet um und liefert, was danach gilt; beim Einschalten kann der Nutzer noch ablehnen. */
  readonly setAutomatic: (value: boolean) => Promise<boolean>;
}

/**
 * Tab „Synchronisierung“. Der Schalter liegt im Profil und nicht in `.mycel/`: Sonst schaltete ein
 * fremder Vault den Sync selbst ein, und ein Gerät entschiede für alle anderen.
 */
export class SyncSettingTab implements SettingTabContribution {
  readonly id = 'sync';
  readonly name = 'Synchronisierung';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private shown = 0;

  constructor(
    document: Document,
    private readonly options: SyncSettingTabOptions,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-sync-settings';
  }

  display(): void {
    const shown = ++this.shown;
    this.containerEl.replaceChildren();
    void this.options.hasRepository().then((hasRepository) => {
      if (shown === this.shown) this.render(hasRepository);
    });
  }

  hide(): void {
    this.shown++;
    this.containerEl.replaceChildren();
  }

  private render(hasRepository: boolean): void {
    this.containerEl.replaceChildren();
    if (!hasRepository) {
      createSettingRow(this.containerEl, {
        name: 'Kein Git-Repository',
        desc:
          'Mycel synchronisiert Vaults, deren Ordner ein Git-Repository mit einem Server ist. ' +
          'Dieser Vault ist noch keines.',
      });
      return;
    }
    const row = createSettingRow(this.containerEl, {
      name: 'Automatisch synchronisieren',
      desc:
        'Gleicht diesen Vault beim Öffnen, in Schreibpausen und vor dem Beenden ab. Während der ' +
        'Arbeit liegen mindestens zehn Minuten dazwischen. Gilt nur für diesen Vault auf diesem ' +
        'Rechner.',
    });
    const { shown } = this;
    addToggle(row.controlEl, {
      value: this.options.isAutomatic(),
      label: 'Automatisch synchronisieren',
      onChange: (value) =>
        void this.options.setAutomatic(value).then((result) => {
          if (result !== value && shown === this.shown) this.render(true);
        }),
    });
  }
}
