import type { SyncTarget } from '@mycel/core';

/** Schlüssel in `localStorage`: Vault-Ordner → bestätigtes Ziel. */
export const SYNC_CONSENT_KEY = 'mycel.syncConsent';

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
    return this.read()[this.vaultRoot] === this.keyOf(target);
  }

  give(target: SyncTarget): void {
    const all = { ...this.read(), [this.vaultRoot]: this.keyOf(target) };
    this.storage?.setItem(SYNC_CONSENT_KEY, JSON.stringify(all));
  }

  private keyOf(target: SyncTarget): string {
    return `${target.address} ${target.branch}`;
  }

  private read(): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(SYNC_CONSENT_KEY) ?? '{}');
      return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
}
