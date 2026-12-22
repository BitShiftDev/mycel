import { addButton, addToggle, createSettingRow, type SettingTabContribution } from '@mycel/api-v2';
import { describeError, type SyncSetupStatus } from '@mycel/core';
import type { SyncSettingTabOptions } from './sync-setting-tab';
import type { SyncSetupActions } from './sync-setup-actions';

/** Inhalt des Tabs „Synchronisierung“. Lädt erst beim ersten Öffnen nach. */
export class SyncSettingView {
  private shown = 0;

  constructor(
    private readonly containerEl: HTMLElement,
    private readonly options: SyncSettingTabOptions,
    private readonly setup: SyncSetupActions,
  ) {}

  show(): void {
    const shown = ++this.shown;
    this.containerEl.replaceChildren();
    void this.setup.status().then(
      (status) => {
        if (shown === this.shown) this.render(status);
      },
      (error: unknown) => {
        if (shown !== this.shown) return;
        const row = createSettingRow(this.containerEl, {
          name: 'Synchronisieren geht hier noch nicht',
          desc: describeError(error),
        });
        addButton(row.controlEl, { text: 'Erneut prüfen', onClick: () => this.show() });
      },
    );
  }

  hide(): void {
    this.shown++;
    this.containerEl.replaceChildren();
  }

  private render(status: SyncSetupStatus): void {
    this.containerEl.replaceChildren();
    if (status.repository === 'linked') this.addAutomatic();
    else this.addConnect();
    this.addAccount(status);
  }

  private addConnect(): void {
    const row = createSettingRow(this.containerEl, {
      name: 'Vault verbinden',
      desc:
        'Mycel gleicht diesen Vault über ein Git-Repository mit deinen anderen Geräten ab, etwa ' +
        'über ein privates Repository auf GitHub. Einen eigenen Server brauchst du nicht.',
    });
    const button = addButton(row.controlEl, {
      text: 'Verbinden …',
      onClick: () => this.refreshAfter(this.setup.connect()),
    });
    button.classList.add('mod-cta');
  }

  private addAutomatic(): void {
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
          if (result !== value && shown === this.shown) this.show();
        }),
    });
  }

  private addAccount({ usesGitHubLogin, isSignedIn }: SyncSetupStatus): void {
    if (!usesGitHubLogin && !isSignedIn) return;
    const row = createSettingRow(this.containerEl, {
      name: isSignedIn ? 'Bei GitHub angemeldet' : 'Nicht bei GitHub angemeldet',
      desc: isSignedIn
        ? 'Abmelden gilt für alle Vaults auf diesem Rechner. Notizen bleiben hier und auf GitHub.'
        : 'Dieser Vault synchronisiert sich erst wieder, wenn du dich anmeldest.',
    });
    addButton(row.controlEl, {
      text: isSignedIn ? 'Abmelden' : 'Anmelden …',
      onClick: () => this.refreshAfter(isSignedIn ? this.setup.signOut() : this.setup.signIn()),
    });
  }

  private refreshAfter(action: Promise<unknown>): void {
    const { shown } = this;
    void action.then(() => {
      if (shown === this.shown) this.show();
    });
  }
}
