import type { SyncTarget } from '@mycel/core';
import type { VaultStorage } from './vault-storage';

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
  constructor(private readonly storage: VaultStorage) {}

  isGiven(target: SyncTarget): boolean {
    return this.storage.read(SYNC_CONSENT_KEY) === this.keyOf(target);
  }

  give(target: SyncTarget): void {
    this.storage.write(SYNC_CONSENT_KEY, this.keyOf(target));
  }

  /** Ob der Sync von selbst laufen soll. Auch dann nur zu einem Ziel mit {@link isGiven}. */
  get isAutomatic(): boolean {
    return this.storage.read(SYNC_AUTOMATIC_KEY) === true;
  }

  set isAutomatic(value: boolean) {
    this.storage.write(SYNC_AUTOMATIC_KEY, value);
  }

  private keyOf(target: SyncTarget): string {
    return `${target.address} ${target.branch}`;
  }
}
