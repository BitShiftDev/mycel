import type { PluginTrust } from '@mycel/compat-obsidian';

/** Schlüssel in `localStorage`: Vault-Ordner → ob der Nutzer Community-Plugins erlaubt hat. */
export const PLUGIN_TRUST_KEY = 'mycel.pluginTrust';

/**
 * Merkt sich je Vault-Ordner die Antwort auf die Frage, ob Community-Plugins laufen dürfen
 * (Bauplan 6.4). Liegt im Profil der App, nicht im Vault: Ein fremder Vault darf sich nicht
 * selbst das Vertrauen aussprechen.
 */
export class StoredPluginTrust implements PluginTrust {
  constructor(
    private readonly storage: Storage | null,
    private readonly vaultRoot: string,
  ) {}

  isTrusted(): boolean {
    return this.read()[this.vaultRoot] === true;
  }

  setTrusted(trusted: boolean): void {
    this.write({ ...this.read(), [this.vaultRoot]: trusted });
  }

  /** Ob der Nutzer für diesen Vault schon geantwortet hat; sonst fragt Mycel beim Öffnen. */
  isDecided(): boolean {
    return typeof this.read()[this.vaultRoot] === 'boolean';
  }

  private read(): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(PLUGIN_TRUST_KEY) ?? '{}');
      return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    } catch {
      // Kaputter Eintrag: lieber erneut fragen als Plugins ungefragt laden.
      return {};
    }
  }

  private write(value: Record<string, unknown>): void {
    this.storage?.setItem(PLUGIN_TRUST_KEY, JSON.stringify(value));
  }
}
