import type { SyncTarget } from '@mycel/core';

/** Schlüssel in `localStorage`: Vault-Ordner → bestätigtes Ziel. */
export const SYNC_CONSENT_KEY = 'mycel.syncConsent';

/** Schlüssel in `localStorage`: Vault-Ordner → `true`, wenn der Sync dort von selbst läuft. */
export const SYNC_AUTOMATIC_KEY = 'mycel.syncAutomatic';

/**
 * Merkt sich je Vault-Ordner, wohin der Nutzer ihn hochladen will. Zeigt das Repository später auf
 * eine andere Adresse oder einen anderen Branch, fragt Mycel neu. Liegt im Profil, nicht im Vault:
 * Ein fremder Vault darf sich nicht selbst die Erlaubnis geben.
 */
export class SyncConsent {
  constructor(
    private readonly storage: Storage | null,
    private readonly vaultRoot: string,
  ) {}

  isGiven(target: SyncTarget): boolean {
    return this.read(SYNC_CONSENT_KEY)[this.vaultRoot] === this.keyOf(target);
  }

  give(target: SyncTarget): void {
    this.write(SYNC_CONSENT_KEY, this.keyOf(target));
  }

  /** Ob der Sync von selbst laufen soll. Auch dann nur zu einem Ziel mit {@link isGiven}. */
  get isAutomatic(): boolean {
    return this.read(SYNC_AUTOMATIC_KEY)[this.vaultRoot] === true;
  }

  set isAutomatic(value: boolean) {
    this.write(SYNC_AUTOMATIC_KEY, value);
  }

  private keyOf(target: SyncTarget): string {
    return `${target.address} ${target.branch}`;
  }

  private write(key: string, value: string | boolean): void {
    this.storage?.setItem(key, JSON.stringify({ ...this.read(key), [this.vaultRoot]: value }));
  }

  private read(key: string): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(key) ?? '{}');
      return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
}
