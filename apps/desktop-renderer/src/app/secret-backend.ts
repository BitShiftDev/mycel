import { t } from '@mycel/i18n';
import type { SecretBackend } from '@mycel/compat-obsidian';
import { SECRET_CHANNELS, type HostIpc, type SecretSnapshot, type SecretWrite } from '@mycel/core';

/**
 * `app.secretStorage` über den Main-Prozess (Bauplan 6.4). Plugins lesen synchron, deshalb liegen
 * die Werte nach {@link load} im Speicher; Änderungen gehen im Hintergrund an den Schlüsselbund.
 */
export class IpcSecretBackend implements SecretBackend {
  private readonly secrets = new Map<string, string>();
  private persistent = true;
  private warned = false;

  constructor(
    private readonly ipc: Pick<HostIpc, 'invoke'> | null,
    private readonly vault: string,
    /** Zeigt dem Nutzer eine Meldung. */
    private readonly warn: (message: string) => void,
  ) {
    this.persistent = ipc !== null;
  }

  async load(): Promise<void> {
    if (!this.ipc) return;
    const snapshot = (await this.ipc.invoke(SECRET_CHANNELS.load, this.vault)) as SecretSnapshot;
    this.persistent = snapshot.persistent;
    // Was während des Ladens schon gesetzt wurde, ist neuer.
    for (const [id, value] of Object.entries(snapshot.secrets)) {
      if (!this.secrets.has(id)) this.secrets.set(id, value);
    }
  }

  get(id: string): string | null {
    return this.secrets.get(id) ?? null;
  }

  set(id: string, value: string | null): void {
    if (value === null) this.secrets.delete(id);
    else this.secrets.set(id, value);
    if (!this.persistent || !this.ipc) {
      if (this.warned || value === null) return;
      this.warned = true;
      this.warn(t('communityPlugins.noKeyring'));
      return;
    }
    const write: SecretWrite = { vault: this.vault, id, value };
    this.ipc.invoke(SECRET_CHANNELS.set, write).catch((error: unknown) => {
      console.error(`Geheimnis "${id}" konnte nicht gespeichert werden:`, error);
      this.warn(t('communityPlugins.secretNotSaved', { id }));
    });
  }

  ids(): string[] {
    return [...this.secrets.keys()];
  }
}
