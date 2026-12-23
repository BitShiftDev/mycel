/**
 * Angaben je Vault-Ordner unter einem Schlüssel in `localStorage`. Sie liegen im Profil und nicht im
 * Vault, weil sie nur für diesen Rechner gelten und ein fremder Vault sie nicht setzen darf.
 */
export class VaultStorage {
  constructor(
    private readonly storage: Storage | null,
    private readonly vaultRoot: string,
  ) {}

  read(key: string): unknown {
    return this.all(key)[this.vaultRoot];
  }

  write(key: string, value: unknown): void {
    this.storage?.setItem(key, JSON.stringify({ ...this.all(key), [this.vaultRoot]: value }));
  }

  private all(key: string): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(key) ?? '{}');
      return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
}
